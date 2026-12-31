import { expect } from "@playwright/test";

export async function verificationLink(request, email) {
  const delivery = await request.get("/api/test-mailbox", {
    params: { email },
  });
  expect(delivery.ok()).toBe(true);
  return (await delivery.json()).link;
}

export async function verifySignup(page, email) {
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
  await page.goto(await verificationLink(page.request, email));
  await page
    .getByRole("button", { name: "Confirm email", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Email verified" }),
  ).toBeVisible();
  await page.getByRole("link", { name: /^Continue/ }).click();
}
