import { test, expect } from "@playwright/test";
import { verificationLink } from "./mailbox.js";

const base = "http://127.0.0.1:5179";
const password = "0731";
async function createUser(browser, name, email) {
  const context = await browser.newContext({ baseURL: base });
  const response = await context.request.post("/api/auth/register", {
    data: { name, email, password, phone: "9876543210" },
  });
  expect(response.status()).toBe(201);
  const data = await response.json();
  const link = await verificationLink(context.request, email);
  const confirmation = await context.request.post("/api/auth/verification/confirm", {
    headers: { Authorization: "Bearer " + data.accessToken },
    data: { token: new URL(link).hash.slice(1) },
  });
  expect(confirmation.ok()).toBe(true);
  return {
    context,
    page: await context.newPage(),
    token: data.accessToken,
    name,
  };
}
const headers = (user) => ({ Authorization: `Bearer ${user.token}` });
async function createBusiness(browser, type, name, suffix) {
  const owner = await createUser(
    browser,
    `${name} Owner`,
    `${suffix}-owner@bookings.local`,
  );
  const applied = await owner.context.request.post("/api/shops/apply", {
    headers: headers(owner),
    data: {
      name,
      businessType: type,
      category: type === "CLASSES" ? "Yoga and fitness" : "Barber",
      description: "Your friendly neighbourhood service.",
      address: "12 Market Road",
      city: "Pune",
      neighborhood: "Baner",
      pinCode: "411045",
      phone: "9876543210",
    },
  });
  expect(applied.status()).toBe(201);
  const { shop } = await applied.json();
  const admin = await browser.newContext({ baseURL: base });
  try {
    const login = await admin.request.post("/api/auth/login", {
      data: {
        email: "admin@thehometownkart.test",
        password: "test-admin-password-123",
      },
    });
    expect(login.status()).toBe(200);
    const { accessToken } = await login.json();
    const approval = await admin.request.patch(
      `/api/admin/shops/${shop._id}/approval`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        data: {
          status: "APPROVED",
          notes: "Verified test business and service details.",
          physicallyVerified: true,
        },
      },
    );
    expect(approval.status()).toBe(200);
  } finally {
    await admin.close();
  }
  return { owner, shop };
}
async function noOverflow(page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);
}

test("classes: provider schedules a session, customer reserves the last seat and receives a private joining link", async ({
  browser,
}) => {
  const { owner, shop } = await createBusiness(
    browser,
    "CLASSES",
    "Flow Online Studio",
    "classes",
  );
  const customer = await createUser(
    browser,
    "Ananya Learner",
    "class-customer@bookings.local",
  );
  const second = await createUser(
    browser,
    "Second Learner",
    "class-second@bookings.local",
  );
  const errors = [];
  for (const person of [owner, customer, second])
    person.page.on("pageerror", (error) => errors.push(error.message));
  try {
    await owner.page.goto("/shopkeeper");
    await expect(
      owner.page.getByRole("heading", { name: "Manage classes" }),
    ).toBeVisible();
    await owner.page.getByRole("button", { name: "Schedule a class" }).click();
    await owner.page.getByLabel("Session title").fill("Beginner Yoga Flow");
    await owner.page.getByLabel("Class type").selectOption("YOGA");
    await owner.page
      .getByLabel("Description", { exact: true })
      .fill("A gentle live yoga session for beginners.");
    const indiaTime = (hours) =>
      new Date(Date.now() + hours * 3600000 + 330 * 60000)
        .toISOString()
        .slice(0, 16);
    await owner.page.getByLabel("Starts at (India time)").fill(indiaTime(2));
    await owner.page.getByLabel("Ends at (India time)").fill(indiaTime(3));
    await owner.page.getByLabel("Total seats").fill("1");
    await owner.page
      .getByLabel("Private meeting link")
      .fill("https://meet.example.com/private-yoga-flow");
    await owner.page
      .getByLabel("Starts at (India time)")
      .fill("2020-01-01T10:00");
    await owner.page.getByRole("button", { name: "Publish session" }).click();
    await expect(
      owner.page
        .getByRole("alert")
        .filter({ hasText: "Choose a start time in the future (India time)." }),
    ).toBeVisible();
    await owner.page.getByLabel("Starts at (India time)").fill(indiaTime(2));
    await owner.page.getByLabel("Ends at (India time)").fill(indiaTime(1));
    await owner.page.getByRole("button", { name: "Publish session" }).click();
    await expect(
      owner.page
        .getByRole("alert")
        .filter({ hasText: "The end time must be after the start time." }),
    ).toBeVisible();
    await owner.page.getByLabel("Ends at (India time)").fill(indiaTime(3));
    await owner.page
      .getByLabel("Private meeting link")
      .fill("http://meet.example.com/private-yoga-flow");
    await owner.page.getByRole("button", { name: "Publish session" }).click();
    await expect(
      owner.page
        .getByRole("alert")
        .filter({ hasText: "Use a secure HTTPS meeting link." }),
    ).toBeVisible();
    await owner.page
      .getByLabel("Private meeting link")
      .fill("  https://meet.example.com/private-yoga-flow  ");
    // A server-side rejection must expose its specific field error, not just the generic summary.
    await owner.page.route(
      `**/api/shops/${shop._id}/class-sessions`,
      async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        await route.fulfill({
          status: 400,
          json: {
            message: "Please check your details.",
            errors: [
              {
                field: "startsAt",
                message: "Choose a start time in the future (India time).",
              },
            ],
          },
        });
      },
    );
    await owner.page.getByRole("button", { name: "Publish session" }).click();
    await expect(
      owner.page.getByLabel("Starts at (India time)"),
    ).toHaveAttribute("aria-invalid", "true");
    await expect(owner.page.locator("form .notice")).toHaveText(
      "Choose a start time in the future (India time).",
    );
    await owner.page.unroute(`**/api/shops/${shop._id}/class-sessions`);
    await owner.page.getByLabel("Starts at (India time)").fill(indiaTime(2.1));
    await owner.page.getByRole("button", { name: "Publish session" }).click();
    await expect(
      owner.page.getByRole("heading", { name: "Beginner Yoga Flow" }),
    ).toBeVisible();
    await customer.page.goto("/classes");
    const card = customer.page.locator("article").filter({
      has: customer.page.getByRole("heading", { name: "Beginner Yoga Flow" }),
    });
    await expect(card.getByText("1 seat left")).toBeVisible();
    await customer.page.screenshot({
      path: "../artifacts/classes-desktop.png",
      fullPage: true,
    });
    await card.getByRole("button", { name: "Reserve my seat" }).click();
    await expect(customer.page).toHaveURL(/\/bookings$/);
    await expect(
      customer.page.getByRole("link", { name: "Join online class" }),
    ).toHaveAttribute("href", "https://meet.example.com/private-yoga-flow");
    await second.page.goto(`/shop/${shop.slug}`);
    await expect(
      second.page.getByRole("button", { name: "Class full" }),
    ).toBeDisabled();
    await owner.page.getByRole("button", { name: "View participants" }).click();
    await expect(
      owner.page.getByRole("listitem").filter({ hasText: customer.name }),
    ).toBeVisible();
    await customer.page.getByRole("button", { name: "Cancel booking" }).click();
    await expect(
      customer.page.getByText("CANCELLED", { exact: true }),
    ).toBeVisible();
    await expect(
      customer.page.getByRole("link", { name: "Join online class" }),
    ).toHaveCount(0);
    await expect(
      second.page.getByRole("button", { name: "Reserve my seat" }),
    ).toBeEnabled();
    await second.page.getByRole("button", { name: "Reserve my seat" }).click();
    await expect(
      second.page.getByRole("link", { name: "Join online class" }),
    ).toBeVisible();
    await owner.page
      .getByRole("button", { name: "Cancel session", exact: true })
      .click();
    await owner.page
      .getByRole("button", { name: "Confirm cancellation" })
      .click();
    await expect(
      second.page.getByText("CANCELLED", { exact: true }),
    ).toBeVisible();
    await expect(
      second.page.getByRole("link", { name: "Join online class" }),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all([
      owner.context.close(),
      customer.context.close(),
      second.context.close(),
    ]);
  }
});

test("home visits require confirmation, show a private pin and allow inbox decisions", async ({
  browser,
}, testInfo) => {
  const { owner, shop } = await createBusiness(
    browser,
    "BARBER",
    "Visiting Barber",
    "visiting",
  );
  const customer = await createUser(
    browser,
    "Riya Customer",
    "home-visit@bookings.local",
  );
  const buyer = customer.page;
  const barber = owner.page;
  const errors = [];
  const sent = [];
  for (const page of [buyer, barber]) {
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 360, height: 800 });
  }
  buyer.on("request", (request) => {
    if (request.url().endsWith("/home-visits"))
      sent.push(request.postDataJSON());
  });
  try {
    const settings = await owner.context.request.patch(
      `/api/shops/${shop._id}`,
      {
        headers: headers(owner),
        data: { coordinates: { lat: 18.53, lng: 73.87 } },
      },
    );
    expect(settings.status()).toBe(200);
    await barber.goto("/shopkeeper/bookings");
    await customer.context.grantPermissions([]);
    await customer.context.setGeolocation({
      latitude: 18.52,
      longitude: 73.87,
      accuracy: 500,
    });
    await buyer.goto(`/shop/${shop.slug}`);
    const request = buyer.getByRole("button", {
      name: "Request for home visit",
    });
    const confirm = buyer.getByRole("button", { name: "Confirm", exact: true });
    await request.click();
    await expect(buyer.getByText(/Allow precise location/)).toBeVisible();
    await expect(confirm).toBeDisabled();
    await customer.context.grantPermissions(["geolocation"]);
    await buyer.getByRole("button", { name: "Try again" }).click();
    await expect(buyer.getByText(/Location is too approximate/)).toBeVisible();
    await expect(confirm).toBeDisabled();
    await customer.context.setGeolocation({
      latitude: 18.52,
      longitude: 73.87,
      accuracy: 12,
    });
    await buyer.getByRole("button", { name: "Try again" }).click();
    await expect(confirm).toBeEnabled();
    await noOverflow(buyer);
    await expect(buyer.getByRole("dialog")).toBeInViewport({ ratio: 1 });
    await buyer.screenshot({ path: testInfo.outputPath("confirm.png") });
    await buyer.getByRole("button", { name: "Cancel", exact: true }).click();
    await request.click();
    await expect(confirm).toBeEnabled();
    expect(sent).toEqual([]);
    await confirm.click();
    await expect(buyer).toHaveURL(/\/bookings$/);
    expect(sent).toEqual([{ lat: 18.52, lng: 73.87, accuracy: 12 }]);
    await expect(buyer.locator(".badge-requested")).toBeVisible();
    await expect(buyer.locator(".queue-position, .arrival-alert")).toHaveCount(
      0,
    );
    await expect(barber.locator(".home-visit-card")).toContainText(
      "Riya Customer",
    );
    await expect(barber.locator(".home-visit-card")).toContainText("1.1 km");
    await noOverflow(barber);
    await barber.screenshot({
      path: testInfo.outputPath("barber.png"),
      fullPage: true,
    });
    await barber.goto("/notifications");
    await barber.getByRole("button", { name: "View location" }).click();
    const details = barber.getByRole("dialog");
    await expect(details).toBeInViewport({ ratio: 1 });
    await expect(details).toContainText("Riya Customer");
    await expect(
      details.getByRole("link", { name: "9876543210" }),
    ).toHaveAttribute("href", "tel:9876543210");
    await expect(
      details.getByRole("link", { name: "Open in Google Maps" }),
    ).toHaveAttribute("href", /query=18\.52%2C73\.87/);
    await noOverflow(barber);
    await expect(details).toBeInViewport({ ratio: 1 });
    await details.getByRole("button", { name: "Close" }).click();
    await barber.getByRole("button", { name: "Accept", exact: true }).click();
    await expect(buyer.locator(".badge-accepted")).toBeVisible();
    await barber.goto("/shopkeeper/bookings");
    await barber.getByRole("button", { name: "Start home visit" }).click();
    await expect(
      barber
        .locator(".ongoing-job")
        .getByRole("button", { name: "View location" }),
    ).toBeVisible();
    await barber.getByRole("button", { name: "Complete job" }).click();
    await expect(buyer.locator(".badge-completed")).toBeVisible();
    await expect(
      barber.getByRole("button", { name: "View location" }),
    ).toHaveCount(0);
    await buyer.goto(`/shop/${shop.slug}`);
    await request.click();
    await confirm.click();
    await barber.getByRole("button", { name: "Reject", exact: true }).click();
    await expect(buyer.locator(".badge-rejected")).toBeVisible();
    await buyer.goto("/notifications");
    await expect(
      buyer.getByText(/Home visit with Visiting Barber · REJECTED/),
    ).toBeVisible();
    const readAll = buyer.getByRole("button", { name: "Mark all as read" });
    await readAll.click();
    await expect(readAll).toBeDisabled();
    await expect(buyer.locator(".notification:not(.read)")).toHaveCount(0);
    await expect(
      buyer.getByRole("link", { name: /Notifications, .* unread/ }),
    ).toHaveCount(0);
    await noOverflow(buyer);
    expect(errors).toEqual([]);
  } finally {
    await owner.context.close();
    await customer.context.close();
  }
});

test("barber: live positions, red arrival alert, swipe acceptance, absent-customer rejection and completion", async ({
  browser,
}) => {
  const { owner, shop } = await createBusiness(
    browser,
    "BARBER",
    "Neighbourhood Barber",
    "barber",
  );
  const customers = [];
  for (let index = 1; index <= 3; index++)
    customers.push(
      await createUser(
        browser,
        `Barber Customer ${index}`,
        `barber-customer-${index}@bookings.local`,
      ),
    );
  const errors = [];
  for (const person of [owner, ...customers])
    person.page.on("pageerror", (error) => errors.push(error.message));
  try {
    for (const person of customers) {
      await person.page.goto(`/shop/${shop.slug}`);
      await person.page.getByRole("button", { name: "Join the queue" }).click();
      await expect(person.page).toHaveURL(/\/bookings$/);
    }
    const third = customers[2].page;
    await expect(third.locator(".queue-position strong")).toHaveText("3");
    await expect(third.locator(".queue-urgent")).toHaveCount(0);
    await owner.page.goto("/shopkeeper");
    await expect(
      owner.page.getByRole("heading", { name: "Live barber queue" }),
    ).toBeVisible();
    const slider = owner.page.getByRole("slider", { name: "Swipe to accept" });
    const box = await slider.boundingBox();
    await owner.page.mouse.move(box.x + 25, box.y + box.height / 2);
    await owner.page.mouse.down();
    await owner.page.mouse.move(
      box.x + box.width - 24,
      box.y + box.height / 2,
      { steps: 12 },
    );
    await owner.page.mouse.up();
    await expect(owner.page.locator(".ongoing-job")).toContainText(
      customers[0].name,
    );
    await expect(third.locator(".queue-position strong")).toHaveText("2");
    await expect(
      third
        .getByRole("alert")
        .filter({ hasText: "Reach the store to avoid missing your turn." }),
    ).toBeVisible();
    await expect(third.locator(".queue-urgent")).toHaveCount(1);
    await third.setViewportSize({ width: 360, height: 800 });
    await noOverflow(third);
    await third.screenshot({
      path: "../artifacts/barber-customer-mobile.png",
      fullPage: true,
    });
    await third
      .getByRole("combobox", { name: "Language / भाषा" })
      .selectOption("hi");
    await expect(
      third
        .getByRole("alert")
        .filter({ hasText: "अपनी बारी छूटने से बचाने के लिए दुकान पहुँचें।" }),
    ).toBeVisible();
    await noOverflow(third);
    await third
      .getByRole("combobox", { name: "Language / भाषा" })
      .selectOption("en");
    await owner.page.screenshot({
      path: "../artifacts/barber-dashboard-desktop.png",
      fullPage: true,
    });
    await owner.page.getByRole("button", { name: "Complete job" }).click();
    const absent = owner.page
      .locator(".waiting-customer")
      .filter({ hasText: customers[1].name });
    await absent
      .getByRole("button", { name: "Customer absent / reject" })
      .click();
    await absent
      .getByLabel("Reason", { exact: true })
      .fill("Customer not present when called");
    await absent.getByRole("button", { name: "Reject appointment" }).click();
    await expect(
      customers[1].page.getByText("REJECTED", { exact: true }),
    ).toBeVisible();
    await expect(third.locator(".queue-position strong")).toHaveText("1");
    // The owner and customer receive independent live updates. Target the
    // new first ticket so a late refresh cannot move focus off the slider.
    await owner.page
      .locator(".waiting-customer")
      .filter({ hasText: customers[2].name })
      .getByRole("slider", { name: "Swipe to accept" })
      .press("End");
    await expect(owner.page.locator(".ongoing-job")).toContainText(
      customers[2].name,
    );
    await expect(third.getByText("Your service is in progress.")).toBeVisible();
    await owner.page.getByRole("button", { name: "Complete job" }).click();
    await expect(third.getByText("COMPLETED", { exact: true })).toBeVisible();
    await owner.page.getByRole("button", { name: "Pause bookings" }).click();
    await expect(
      owner.page.getByRole("button", { name: "Open bookings" }),
    ).toBeVisible();
    await third.goto(`/shop/${shop.slug}`);
    await expect(
      third.getByRole("button", { name: "Join the queue" }),
    ).toBeDisabled();
    await owner.page.setViewportSize({ width: 360, height: 800 });
    await noOverflow(owner.page);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all([
      owner.context.close(),
      ...customers.map((person) => person.context.close()),
    ]);
  }
});
