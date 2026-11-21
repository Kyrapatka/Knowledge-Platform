import { expect, type Locator } from "@playwright/test";

/** Choose through the visible control, using its native value bridge only to read the option label. */
export async function chooseOption(
  control: Locator,
  option: string | { label: string },
) {
  await expect(control).toBeVisible();
  if (await control.evaluate((node) => node.tagName === "SELECT")) {
    await control.selectOption(option);
    return;
  }
  const label = await control.evaluate((node, option) => {
    const select = node.closest(".atlas-select")?.querySelector("select");
    const item = [...(select?.options || [])].find((item) =>
      typeof option === "string"
        ? item.value === option
        : item.label === option.label,
    );
    if (!item) throw Error("The visible dropdown has no matching option");
    return item.label;
  }, option);
  await control.click();
  await control
    .page()
    .getByRole("option", { name: label, exact: true })
    .click();
}
