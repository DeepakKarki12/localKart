import { test, expect } from "@playwright/test";
import { verificationLink, verifySignup } from "./mailbox.js";

async function signInAdmin(page, testInfo) {
  await page.goto("/login");
  if (testInfo) {
    await expect(page.locator(".auth-card")).toHaveCSS(
      "background-image",
      /gradient/,
    );
    await expect(page.locator("#email")).toHaveCSS(
      "background-color",
      "rgb(12, 30, 41)",
    );
    await page.screenshot({ path: testInfo.outputPath("login.png") });
  }
  await page.getByLabel("Email address").fill("admin@thehometownkart.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill("test-admin-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL("/");
}

async function saveSettings(page) {
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/admin/settings") &&
      response.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Save changes" }).click();
  expect((await saved).ok()).toBe(true);
}

test("Gold and Royal membership passes can be assigned, paused and revoked", async ({
  page,
  browser,
}) => {
  const customer = await browser.newPage();
  try {
    const registered = await customer.request.post("/api/auth/register", {
      data: {
        name: "Pass Member",
        email: "pass@thehometownkart.test",
        phone: "9876543210",
        password: "0341",
      },
    });
    expect(registered.ok()).toBe(true);
    const { user, accessToken } = await registered.json();
    expect(user.membershipActive).toBe(false);
    const denied = await customer.request.patch(
      `/api/admin/users/${user.id}/membership`,
      {
        headers: { Authorization: "Bearer " + accessToken },
        data: { membershipTier: "royal", membershipActive: true },
      },
    );
    expect(denied.status()).toBe(403);
    await signInAdmin(page);
    async function assign(tier, status) {
      await page.goto("/admin/users");
      const row = page.getByRole("row").filter({ hasText: user.email });
      await row.getByRole("button", { name: "Manage status" }).click();
      await page.getByLabel("Membership tier").selectOption(tier);
      await page.getByLabel("Pass status").selectOption(status);
      await page.getByRole("button", { name: "Save membership pass" }).click();
      await expect(page.getByLabel("Pass status")).toHaveCount(0);
    }
    await assign("gold", "on");
    await customer.goto("/");
    await customer.getByRole("link", { name: /Gold Pass/ }).click();
    await expect(
      customer.getByRole("region", { name: "Membership pass" }),
    ).toContainText(user.name);
    await assign("royal", "on");
    await customer.reload();
    await expect(
      customer.getByRole("heading", { name: "Royal Pass" }),
    ).toBeVisible();
    for (const setting of ["off", "on"]) {
      await page.goto("/admin/settings");
      await page.getByLabel("Gold and Royal passes").selectOption(setting);
      await saveSettings(page);
      await customer.reload();
      await expect(
        customer.getByRole("heading", { name: /Hello/ }),
      ).toBeVisible();
      await expect(customer.locator(".member-pass.royal")).toHaveCount(
        setting === "on" ? 1 : 0,
      );
    }
    await assign("royal", "off");
    await customer.reload();
    await expect(
      customer.getByRole("heading", { name: /Hello/ }),
    ).toBeVisible();
    await expect(customer.locator(".member-pass")).toHaveCount(0);
  } finally {
    await customer.close();
  }
});

test("admin can adjust or turn off winter snow across the site", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await signInAdmin(page);
  await page.goto("/admin/settings");
  const intensity = page.getByLabel("Snowfall intensity");
  await expect(intensity).toHaveValue("moderate");
  const snow = page.locator(".site-snow");
  // Each crystal is drawn with a single stroke. Count them in the next frame.
  const crystals = () =>
    snow.evaluate(
      (canvas) =>
        new Promise((resolve) => {
          const ctx = canvas.getContext("2d");
          const stroke = ctx.stroke;
          let count = 0;
          ctx.stroke = function (...args) {
            if (++count === 1)
              requestAnimationFrame(() => {
                ctx.stroke = stroke;
                resolve(count);
              });
            stroke.apply(this, args);
          };
        }),
    );
  const normal = await crystals();
  for (const level of ["light", "heavy", "off", "moderate"]) {
    await intensity.selectOption(level);
    const refreshed = page.waitForResponse(
      (response) => response.url().endsWith("/api/settings") && response.ok(),
    );
    await saveSettings(page);
    expect((await (await refreshed).json()).snowfallIntensity).toBe(level);
    if (level === "off") {
      await expect(snow).toHaveCount(0);
      await expect(page.locator(".snow-control")).toHaveCount(0);
      await expect(page.locator("html")).toHaveAttribute(
        "data-theme",
        "winter",
      );
      continue;
    }
    if (level === "light") await expect.poll(crystals).toBeLessThan(normal);
    if (level === "heavy") await expect.poll(crystals).toBeGreaterThan(normal);
    if (level === "moderate") await expect.poll(crystals).toBe(normal);
  }
});

test("homepage features follow the saved rotation settings", async ({
  page,
}) => {
  await signInAdmin(page);
  for (const mode of ["on", "off"]) {
    await page.goto("/admin/settings");
    await page.getByLabel("Homepage feature rotation").selectOption(mode);
    await page.getByLabel("Seconds per feature").fill("2");
    await saveSettings(page);
    await page.goto("/");
    const hero = page.locator(".hero");
    await expect(hero).toHaveAttribute("data-slide", "0");
    if (mode === "on") {
      await expect(hero).toHaveAttribute("data-slide", "1", { timeout: 4500 });
    } else {
      await page.clock.install();
      await page.clock.fastForward(7000);
      await expect(hero).toHaveAttribute("data-slide", "0");
      await hero.getByRole("button", { name: "Next" }).click();
      await expect(hero).toHaveAttribute("data-slide", "1");
    }
  }
});

for (const [role, path] of [
  ["admin", "/admin/shops"],
  ["shopkeeper", "/shopkeeper/requests"],
  ["customer", "/orders"],
]) {
  test(`notification sound for ${role} plays only for new arrivals`, async ({
    page,
  }) => {
    const user = { id: "000000000000000000000001", name: "Test", role };
    const shop = {
      _id: "000000000000000000000002",
      businessType: "RETAIL",
      approvalStatus: "APPROVED",
      active: true,
    };
    const item = (id) => ({
      _id: String(id),
      message: "New alert",
      ...(role === "admin"
        ? { type: "NEW_ORDER", orderNumber: "A123", orderId: "123" }
        : {}),
      createdAt: new Date(1730000000000 + id * 1000).toISOString(),
    });
    const inbox = [item(1)];
    const requests = [];
    await page.clock.install();
    // Observe calls to the device speech engine, including the exact words.
    await page.addInitScript(() => {
      window.spoken = [];
      const speak = speechSynthesis.speak.bind(speechSynthesis);
      speechSynthesis.speak = (utterance) => {
        window.spoken.push(utterance.text);
        speak(utterance);
      };
    });
    await page.route("**/api/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const list = pathname.endsWith("/notifications")
        ? inbox
        : pathname.endsWith("/requests")
          ? requests
          : [];
      let body = { items: list, total: list.length, pages: 1 };
      if (pathname.endsWith("/auth/refresh"))
        body = { user, accessToken: "test-token" };
      if (pathname.endsWith("/shops/mine")) body = { shop };
      await route.fulfill({ json: body });
    });
    const count = () => page.evaluate(() => window.spoken.length);
    const bell = page.locator('header a[href="/notifications"]');
    await page.goto(path);
    await expect(bell).toHaveText("1");
    await page.getByRole("heading", { level: 1 }).first().click();
    expect(await count()).toBe(0);
    inbox.unshift({
      ...item(2),
      ...(role === "customer"
        ? { type: "ORDER_STATUS", orderStatus: "READY_FOR_PICKUP" }
        : { type: "NEW_ORDER" }),
    });
    await page.clock.fastForward(16000);
    await expect(bell).toHaveText("2");
    await expect.poll(count).toBe(1);
    expect(await page.evaluate(() => window.spoken[0])).toBe(
      role === "customer" ? "Order ready for pickup." : "New order received.",
    );
    await page.clock.fastForward(16000);
    inbox.shift();
    await page.clock.fastForward(16000);
    await expect(bell).toHaveText("1");
    expect(await count()).toBe(1);
    if (role === "customer") {
      inbox.unshift({
        ...item(3),
        type: "ORDER_STATUS",
        orderStatus: "PREPARING",
      });
      await page.clock.fastForward(16000);
      await expect.poll(count).toBe(2);
      expect(await page.evaluate(() => window.spoken[1])).toBe(
        "Order accepted and being prepared.",
      );
      inbox.shift();
      await page.clock.fastForward(16000);
      await expect(bell).toHaveText("1");
    }
    if (role === "shopkeeper") {
      requests.unshift(item(3));
      await page.clock.fastForward(16000);
      await expect.poll(count).toBe(2);
      expect(await page.evaluate(() => window.spoken[1])).toBe(
        "New product request.",
      );
    }
    await bell.click();
    const dropdown = page.getByRole("dialog", { name: "Notifications" });
    await expect(dropdown).toBeVisible();
    if (role === "admin")
      await expect(
        dropdown.getByText("New order A123 received."),
      ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(path);
    await expect(page.locator(".inbox-backdrop")).toHaveCSS(
      "backdrop-filter",
      /blur/,
    );
    await page.keyboard.press("Escape");
    await expect(dropdown).toBeHidden();
    await bell.click();
    const toggle = page.getByRole("button", { name: "Notification sound" });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    const before = await count();
    inbox.unshift(item(4));
    await page.clock.fastForward(16000);
    await expect(bell).toHaveText("2");
    expect(await count()).toBe(before);
    await page.reload();
    await bell.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect.poll(count).toBe(1);
    await page.getByRole("button", { name: "Test voice" }).click();
    await expect.poll(count).toBe(2);
  });
}

test("mobile shopkeeper access and four-digit registration", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/login");
  await expect(page.locator(".service-nav, .mobile-nav")).toHaveCount(0);
  const forOwners = page.getByRole("link", { name: "For shopkeepers" });
  await expect(forOwners).toBeInViewport();
  await forOwners.click();
  await expect(page.locator(".service-nav")).toHaveCount(0);
  await page.getByRole("link", { name: "Create owner account" }).click();
  await page.getByLabel("Full name").fill("Store Owner");
  await page.getByLabel("Email address").fill("new-owner@thehometownkart.test");
  await page.getByLabel("Mobile number").fill("9876543210");
  const password = page.getByLabel("Password", { exact: true });
  await expect(password).toHaveAttribute("inputmode", "numeric");
  await password.fill("123a");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.locator("#password-error")).toHaveText(
    "Use exactly 4 digits.",
  );
  await password.fill("0274");
  await page.getByRole("button", { name: "Create account" }).click();
    await verifySignup(page, "new-owner@thehometownkart.test");
  await expect(
    page.getByRole("heading", { name: "Store application" }),
  ).toBeVisible();
  await expect(page.locator(".service-nav")).toHaveCount(0);
});

test("English and Hindi switch immediately, preserve form input, persist after reload and fit mobile", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/login");
  const language = page.getByRole("combobox", { name: "Language / भाषा" });
  await expect(language).toHaveValue("en");
  await page.getByLabel("Email address").fill("neighbor@example.com");
  await page.getByLabel("Password", { exact: true }).fill("private-password");
  await language.selectOption("hi");
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(
    page.getByRole("heading", { name: "TheHometownKart में लॉग इन करें" }),
  ).toBeVisible();
  await expect(page.getByLabel("ईमेल पता")).toHaveValue("neighbor@example.com");
  await expect(page.getByLabel("पासवर्ड", { exact: true })).toHaveValue(
    "private-password",
  );
  await page.reload();
  await expect(language).toHaveValue("hi");
  await page.goto("/shops");
  await expect(
    page.getByRole("heading", { name: "अच्छी चीज़ें, पास ही।" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(language).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await language.selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(
    page.getByRole("heading", { name: "Good things, nearby." }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("Hindi shopkeeper queue preserves order data and sends status codes in English", async ({
  page,
}) => {
  const shopId = "000000000000000000000001";
  const user = {
    id: "000000000000000000000002",
    role: "shopkeeper",
    name: "Neighbour Store Owner",
    email: "owner@example.com",
  };
  const shop = {
    _id: shopId,
    name: "Fresh Local Store",
    approvalStatus: "APPROVED",
    active: true,
  };
  const order = {
    _id: "000000000000000000000003",
    orderNumber: "THK-TEST-1",
    createdAt: new Date().toISOString(),
    orderStatus: "PENDING",
    fulfillmentMethod: "pickup",
    customerName: "Amit Kumar",
    phone: "9876543210",
    paymentMethod: "PAY_AT_STORE",
    paymentStatus: "UNPAID",
    totalAmount: 5000,
    deliveryFee: 0,
    items: [
      {
        productId: "000000000000000000000004",
        name: "Fresh Bread",
        unit: "pack",
        quantity: 1,
        price: 5000,
      },
    ],
    statusHistory: [],
  };
  let submitted;
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    let body = { items: [], total: 0, pages: 0 };
    if (url.pathname.endsWith("/auth/refresh"))
      body = { user, accessToken: "test-token" };
    else if (url.pathname.endsWith("/shops/mine")) body = { shop };
    else if (url.pathname.endsWith(`/orders/${order._id}/status`)) {
      submitted = route.request().postDataJSON();
      order.orderStatus = submitted.status;
      body = { order };
    } else if (url.pathname.endsWith(`/shops/${shopId}/orders`))
      body = { items: [order], total: 1, pages: 1 };
    await route.fulfill({ json: body });
  });
  await page.goto("/shopkeeper/orders");
  await page
    .getByRole("combobox", { name: "Language / भाषा" })
    .selectOption("hi");
  await expect(
    page.getByRole("heading", { name: "नए और चालू ऑर्डर" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "पिछले ऑर्डर" })).toBeVisible();
  await expect(page.getByText("Fresh Bread", { exact: false })).toBeVisible();
  await expect(page.getByText("Amit Kumar", { exact: false })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Fresh Local Store" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "स्वीकार करें और तैयारी शुरू करें", exact: true })
    .click();
  await expect.poll(() => submitted?.status).toBe("PREPARING");
  await expect(
    page.getByRole("button", { name: "लेने के लिए तैयार करें", exact: true }),
  ).toBeVisible();
});

test("email fields suggest Gmail after @ and support click, keyboard selection and other domains", async ({
  page,
}) => {
  const signInRequests = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().endsWith("/api/auth/login")
    )
      signInRequests.push(request);
  });
  await page.goto("/login");
  const email = page.getByLabel("Email address");
  await email.fill("neighbor@");
  await expect(
    page.getByRole("option", { name: /neighbor@gmail.com/ }),
  ).toBeVisible();
  await email.press("Enter");
  await expect(email).toHaveValue("neighbor@gmail.com");
  await expect(
    page.getByRole("listbox", { name: "Email suggestions" }),
  ).toHaveCount(0);
  expect(signInRequests).toHaveLength(0);
  await email.fill("neighbor@gm");
  await page.getByRole("option", { name: /neighbor@gmail.com/ }).click();
  await expect(email).toHaveValue("neighbor@gmail.com");
  await email.fill("neighbor@example.com");
  await expect(
    page.getByRole("listbox", { name: "Email suggestions" }),
  ).toHaveCount(0);
  await expect(email).toHaveValue("neighbor@example.com");
  await email.fill("neighbor@");
  await email.press("Escape");
  await expect(
    page.getByRole("listbox", { name: "Email suggestions" }),
  ).toHaveCount(0);
  await page.goto("/register");
  await page.getByLabel("Email address").fill("newneighbor@");
  await page.getByLabel("Email address").press("Tab");
  await expect(page.getByLabel("Email address")).toHaveValue(
    "newneighbor@gmail.com",
  );
  await expect(page.getByLabel("Mobile number", { exact: true })).toBeFocused();
});

test("winter snow moves, can be paused and respects reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.locator(".service-nav")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "winter");
  const snow = page.locator(".site-snow");
  await expect(snow).toBeVisible();
  await page.locator(".winter-scene img").evaluate((img) => img.decode());
  const frame = () => snow.evaluate((el) => el.toDataURL());
  const first = await frame();
  await expect.poll(async () => (await frame()) !== first).toBe(true);
  await page.screenshot({ path: "../artifacts/winter-home.png" });
  await expect(page.locator(".home-stores .empty")).toHaveCount(0);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator(".hero a")).toHaveAttribute(
    "href",
    "/?service=barbers",
  );
  await expect(snow).toBeVisible();
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(snow).toBeVisible();
  for (const width of [320, 360, 390, 700, 768, 1061, 1180]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await snow.boundingBox()).toEqual({
      x: 0,
      y: 0,
      width,
      height: 800,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      String(width),
    ).toBe(true);
    const logo = await page.locator(".nav .brand span").boundingBox();
    const control = await page.locator(".snow-control").boundingBox();
    expect(logo.x + logo.width, String(width)).toBeLessThanOrEqual(control.x);
    if (width === 390)
      await page.screenshot({ path: "../artifacts/winter-mobile.png" });
  }
  await page.getByRole("button", { name: "Pause snowfall" }).click();
  await expect(snow).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Start snowfall" }).click();
  await expect(snow).toBeVisible();
  await page.goto("/shops");
  await expect(snow).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(snow).toHaveCount(0);
});
test("homepage switches between stores, classes and nearby barbers", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/class-sessions?*", (route) => {
    const filter = new URL(route.request().url()).searchParams.get(
      "discipline",
    );
    const items =
      filter === "YOGA"
        ? []
        : [
            {
              _id: "class1",
              title: "Morning fitness",
              discipline: "GYM",
              capacity: 10,
              reservedSeats: 3,
              startsAt: "2027-01-08T04:30:00Z",
              endsAt: "2027-01-08T05:30:00Z",
            },
          ];
    return route.fulfill({ json: { items, pages: 1 } });
  });
  await page.route("**/api/shops?*", (route) => {
    const barber =
      new URL(route.request().url()).searchParams.get("businessType") ===
      "BARBER";
    const items = barber
      ? [
          {
            _id: "barber",
            slug: "local-barber",
            businessType: "BARBER",
            name: "Local Barber",
            neighborhood: "Baner",
            city: "Pune",
          },
        ]
      : [];
    return route.fulfill({ json: { items, pages: 1 } });
  });
  await page.goto("/");
  const services = page.locator(".service-links");
  await services.getByText("Classes", { exact: true }).click();
  await expect(page).toHaveURL("/?service=classes");
  await expect(page.locator(".hero h1")).toContainText("Online classes");
  await expect(page.locator(".class-card")).toContainText("Morning fitness");
  await expect(
    page.getByRole("link", { name: "Sign in to book" }),
  ).toHaveAttribute("href", "/login?next=%2F%3Fservice%3Dclasses");
  await page.screenshot({ path: testInfo.outputPath("classes.png") });
  await page.getByRole("button", { name: "Yoga" }).click();
  await expect(page.locator(".home-stores .service-empty")).toHaveText(
    "No upcoming classes yet",
  );
  await expect(page.locator(".home-stores .panel")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("empty.png") });
  await services.getByText("Barber appointments").click();
  await expect(page).toHaveURL("/?service=barbers");
  await expect(page.locator(".hero h1")).toContainText("Find a barber");
  await expect(page.locator(".store-card")).toHaveAttribute(
    "href",
    "/shop/local-barber",
  );
  await page.screenshot({ path: testInfo.outputPath("barbers.png") });
  await page.route("**/api/shops?*", (route) =>
    route.fulfill({ json: { items: [], pages: 1 } }),
  );
  await page.reload();
  await expect(page.locator(".service-empty")).toHaveText(
    "No barbers available nearby",
  );
  await services.getByText("Stores", { exact: true }).click();
  await expect(page.locator(".browse-categories")).toBeVisible();
  await expect(page.locator(".service-empty")).toHaveText(
    "No participating stores here yet",
  );
});
test("a shopper can correct their signup email and confirm it from a different browser", async ({ browser, page }) => {
  const original = "typo@shopper.test";
  const corrected = "correct@shopper.test";
  await page.goto("/register?next=%2Fclasses");
  await page.getByLabel("Full name").fill("Local Shopper");
  await page.getByLabel("Email address").fill(original);
  await page.getByLabel("Mobile number").fill("9876543210");
  await page.getByLabel("Password", { exact: true }).fill("0371");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("button", { name: "Change email" }).click();
  await page.getByLabel("Correct email address").fill(corrected);
  await page.getByLabel("Current password").fill("0371");
  await page.getByRole("button", { name: "Send verification email" }).click();
  await expect(page.getByText(/We sent a verification link/)).toContainText(corrected);
  const second = await browser.newPage();
  try {
    await second.goto(await verificationLink(page.request, corrected));
    await second.getByLabel("Email address").fill(original);
    await second.getByLabel("Password", { exact: true }).fill("0371");
    await second.getByRole("button", { name: "Sign in", exact: true }).click();
    await second.getByRole("button", { name: "Confirm email", exact: true }).click();
    await expect(second.getByRole("heading", { name: "Email verified" })).toBeVisible();
    await second.getByRole("link", { name: "Continue", exact: true }).click();
    await expect(second).toHaveURL("/classes");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Email verified" })).toBeVisible();
  } finally {
    await second.close();
  }
});

test("new password and language work in a fresh browser", async ({
  page,
  browser,
}) => {
  await page.goto("/register");
  const email = "preference@thehometownkart.test";
  await page.getByLabel("Full name").fill("Test Customer");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Mobile number").fill("9876543210");
  await page.getByLabel("Password", { exact: true }).fill("0192");
  await page.getByRole("button", { name: "Create account" }).click();
  await verifySignup(page, email);
  await page.getByRole("link", { name: "Change password" }).click();
  await page.getByLabel("Current password").fill("0192");
  await page.getByLabel("New password", { exact: true }).fill("0456");
  await page.getByLabel("Confirm new password").fill("0457");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText("Passwords do not match.")).toBeVisible();
  await page.getByLabel("Confirm new password").fill("0456");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText(/Password changed/)).toBeVisible();
  const language = page.getByRole("combobox", { name: "Language / भाषा" });
  await language.selectOption("hi");
  await expect(language).toBeEnabled();
  const next = await browser.newPage();
  try {
    await next.goto("/login");
    await next.getByLabel("Email address").fill(email);
    await next.getByLabel("Password", { exact: true }).fill("0456");
    await next.getByRole("button", { name: "Sign in" }).click();
    await expect(next).toHaveURL("/");
    await expect(next.locator("html")).toHaveAttribute("lang", "hi");
    await next.locator('.nav-account[href="/account"]').click();
    await expect(next.getByRole("link", { name: "पासवर्ड बदलें" })).toBeVisible();
  } finally {
    await next.close();
  }
});

test("admin can switch the whole site between winter and classic", async ({
  page,
}, testInfo) => {
  await signInAdmin(page, testInfo);
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(page.locator(".metric").first()).toHaveCSS(
    "background-color",
    /rgba\(255, 255, 255, 0\.0/,
  );
  await page.screenshot({
    path: testInfo.outputPath("admin.png"),
    fullPage: true,
  });
  await page.goto("/admin/settings");
  await expect(
    page.getByRole("link", { name: "Change password" }),
  ).toHaveAttribute("href", "/account/password");
  const theme = page.getByLabel("Site theme");
  await expect(theme).toHaveValue("winter");
  for (const value of ["classic", "winter"]) {
    await theme.selectOption(value);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", value);
    await page.reload();
    await expect(theme).toHaveValue(value);
    await expect(page.locator(".snow-control")).toHaveCount(
      value === "winter" ? 1 : 0,
    );
  }
});

test("admin can change a long password to a four-digit PIN and sign back in", async ({
  page,
  browser,
}) => {
  const initial = "test-admin-password-123";
  const pin = "0371";
  async function login(tab, password) {
    await tab.goto("/login");
    await tab.getByLabel("Email address").fill("admin@thehometownkart.test");
    await tab.getByLabel("Password", { exact: true }).fill(password);
    await tab.getByRole("button", { name: "Sign in" }).click();
    await expect(tab).toHaveURL("/");
  }
  async function change(current, next) {
    await page.goto("/account/password");
    await page.getByLabel("Current password").fill(current);
    await page.getByLabel("New password", { exact: true }).fill(next);
    await page.getByLabel("Confirm new password").fill(next);
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page).toHaveURL(/\/account$/);
  }
  await login(page, initial);
  await change(initial, pin);
  const fresh = await browser.newPage();
  try {
    await login(fresh, pin);
  } finally {
    await fresh.close();
    await change(pin, initial);
  }
});
