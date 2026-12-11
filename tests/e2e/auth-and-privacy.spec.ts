import { expect, test, type TestInfo } from "@playwright/test";

function buildUniqueStudentIdentity(testInfo: TestInfo) {
  const ts = Date.now();
  const rand = Math.floor(10 + Math.random() * 90);
  const npmSuffix = String(ts % 100_000).padStart(5, "0");
  const npm = `23081${npmSuffix}${testInfo.parallelIndex}${rand}`;
  const email = `e2e_pr5_${ts}_${testInfo.parallelIndex}_${rand}@gmail.com`;
  const secondEmail = `e2e_pr5_dup_${ts}_${testInfo.parallelIndex}_${rand}@gmail.com`;
  return {
    name: "Cut Nyak Dhien",
    email,
    secondEmail,
    password: "PasswordKuat123",
    npm,
  };
}

test.describe("Auth, Register, Settings Privacy & Reset Password", () => {
  test("landing page renders headline, quick CTAs, and has no horizontal overflow", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Pelacak SKK dan Asisten SKPI untuk Mahasiswa USK/i,
      }),
    ).toBeVisible();

    await expect(
      page.getByRole("link", { name: "Daftar Sekarang" }),
    ).toHaveAttribute("href", "/register");
    await expect(
      page.getByRole("link", { name: "Lihat Leaderboard" }),
    ).toHaveAttribute("href", "/leaderboard");

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
  });

  test("register -> privacy toggle -> reload -> logout -> duplicate NPM rejected -> login preserves privacy", async ({
    page,
  }, testInfo) => {
    const student = buildUniqueStudentIdentity(testInfo);

    await page.goto("/register");

    await page.locator("#reg-name").fill(student.name);
    await page.locator("#reg-email").fill(student.email);
    await page.locator("#reg-password").fill(student.password);
    await page.locator("#reg-npm").fill(student.npm);
    await page.locator("#prodi-search").fill("Informatika");
    await page.locator('[data-prodi-code="fmipa-s1-informatika"]').click();

    await page.getByRole("button", { name: "Daftar" }).click();
    await expect(page).toHaveURL(/\/settings/);

    const hideNpmSwitch = page.locator("#switch-hide-npm");
    const anonNameSwitch = page.locator("#switch-anonymous-name");

    await expect(hideNpmSwitch).toHaveAttribute("aria-checked", "true");
    await expect(anonNameSwitch).toHaveAttribute("aria-checked", "false");

    await anonNameSwitch.click();

    await expect(page.getByRole("status")).toContainText(
      "Pengaturan privasi berhasil disimpan",
    );
    await expect(anonNameSwitch).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(".switch-row").first()).toContainText(
      "Mahasiswa #",
    );

    await page.reload();
    await expect(anonNameSwitch).toHaveAttribute("aria-checked", "true");

    await page.getByRole("button", { name: "Keluar dari Akun" }).click();
    await expect(page).toHaveURL(/\/login/);

    await expect(
      page.getByText("Bantuan Lupa Password & Sengketa NPM"),
    ).toBeVisible();

    await page.goto("/register");
    await page.locator("#reg-name").fill("Mahasiswa Kedua");
    await page.locator("#reg-email").fill(student.secondEmail);
    await page.locator("#reg-password").fill(student.password);
    await page.locator("#reg-npm").fill(student.npm);
    await page.locator("#prodi-search").fill("Informatika");
    await page.locator('[data-prodi-code="fmipa-s1-informatika"]').click();
    await page.getByRole("button", { name: "Daftar" }).click();

    await expect(page).toHaveURL(/\/register/);
    await expect(page.locator('[role="alert"].alert-error')).toContainText(
      "NPM ini sudah terdaftar pada akun lain",
    );

    await page.goto("/login");
    await page.locator("#login-email").fill(student.email);
    await page.locator("#login-password").fill(student.password);
    await page.getByRole("button", { name: "Masuk" }).click();

    await expect(page).toHaveURL(/\/settings/);
    await expect(page.locator("#switch-anonymous-name")).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  test("reset password with invalid token displays Indonesian error alert", async ({
    page,
  }) => {
    await page.goto("/reset-password?token=kode-tidak-valid-pr5");

    await expect(page.locator("#reset-token")).toHaveValue(
      "kode-tidak-valid-pr5",
    );
    await page.locator("#reset-password").fill("PasswordBaru123");
    await page.locator("#reset-confirm").fill("PasswordBaru123");
    await page.getByRole("button", { name: "Simpan Password Baru" }).click();

    await expect(page.locator('[role="alert"].alert-error')).toContainText(
      "Kode reset tidak valid, sudah digunakan, atau kedaluwarsa",
    );
  });

  test("register page meets fast LCP under 2500ms", async ({ page }) => {
    await page.addInitScript(() => {
      const target = window as unknown as { __skapiLcpMs?: number };
      target.__skapiLcpMs = 0;
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          target.__skapiLcpMs = entry.startTime;
        }
      });
      observer.observe({ type: "largest-contentful-paint", buffered: true });
    });

    await page.goto("/register", { waitUntil: "load" });
    await expect(
      page.getByRole("heading", { level: 1, name: "Daftar Akun Skapi" }),
    ).toBeVisible();
    await expect(page.locator("#reg-name")).toBeVisible();

    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const target = window as unknown as { __skapiLcpMs?: number };
            return target.__skapiLcpMs ?? 0;
          }),
        { timeout: 3000 },
      )
      .toBeGreaterThan(0);

    const lcpMs = await page.evaluate(() => {
      const target = window as unknown as { __skapiLcpMs?: number };
      return target.__skapiLcpMs ?? 0;
    });

    console.log(`REGISTER_LCP_MS=${Math.round(lcpMs)}`);
    expect(lcpMs).toBeGreaterThan(0);
    expect(lcpMs).toBeLessThan(2500);
  });
});
