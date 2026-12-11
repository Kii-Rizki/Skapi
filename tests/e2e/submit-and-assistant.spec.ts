import { expect, test, type Page, type TestInfo } from "@playwright/test";

function buildUniqueStudentIdentity(testInfo: TestInfo, tag: string) {
  const ts = Date.now();
  const rand = Math.floor(10 + Math.random() * 90);
  const npmSuffix = String(ts % 100_000).padStart(5, "0");
  const npm = `23082${npmSuffix}${testInfo.parallelIndex}${rand}`;
  const email = `e2e_pr6_${tag}_${ts}_${testInfo.parallelIndex}_${rand}@gmail.com`;
  return {
    name: "Teuku Umar",
    email,
    password: "PasswordKuat123",
    npm,
  };
}

function makePdfBuffer(label: string, totalBytes?: number): Buffer {
  const header = Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Title (${label}) >>\nendobj\n%%EOF\n`,
    "utf8",
  );
  if (!totalBytes || totalBytes <= header.byteLength) {
    return header;
  }
  const padding = Buffer.alloc(totalBytes - header.byteLength, 0x20);
  return Buffer.concat([header, padding]);
}

async function registerStudent(
  page: Page,
  testInfo: TestInfo,
  tag: string,
): Promise<void> {
  const student = buildUniqueStudentIdentity(testInfo, tag);

  await page.goto("/register", { waitUntil: "load" });
  await expect(page.locator("#reg-name")).toBeVisible();

  await page.locator("#reg-name").fill(student.name);
  await page.locator("#reg-email").fill(student.email);
  await page.locator("#reg-password").fill(student.password);
  await page.locator("#reg-npm").fill(student.npm);
  await page.locator("#prodi-search").fill("Informatika");
  await page.locator('[data-prodi-code="fmipa-s1-informatika"]').click();

  await page.getByRole("button", { name: "Daftar" }).click();
  await expect(page).toHaveURL(/\/settings/);
}

test.describe("Activity New, Bulk Draft & Official Assistant", () => {
  test("bulk upload 2 PDFs -> complete 1 draft with ID 252 -> copy & check sudah disetor on /assistant", async ({
    page,
    context,
  }, testInfo) => {
    await registerStudent(page, testInfo, "bulk");

    await page.goto("/activities/bulk", { waitUntil: "load" });
    await expect(
      page.getByRole("heading", { level: 1, name: "Bulk Upload PDF ke Draft" }),
    ).toBeVisible();
    await expect(page.locator("#bulk-pdf-upload")).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

    await page.locator("#bulk-pdf-upload").setInputFiles([
      {
        name: "hibah-pengabdian-satu.pdf",
        mimeType: "application/pdf",
        buffer: makePdfBuffer("Bulk Draft 1"),
      },
      {
        name: "sertifikat-seminar-dua.pdf",
        mimeType: "application/pdf",
        buffer: makePdfBuffer("Bulk Draft 2"),
      },
    ]);

    await page
      .getByRole("button", { name: "Unggah ke Daftar Draft" })
      .click();

    const draftCards = page.locator("[data-draft-id]");
    await expect(draftCards).toHaveCount(2);

    const firstDraft = draftCards.first();
    const firstDraftId = await firstDraft.getAttribute("data-draft-id");
    expect(firstDraftId).toBeTruthy();

    await firstDraft.getByRole("button", { name: "Lengkapi Draft" }).click();

    await page
      .locator(`#draft-${firstDraftId}-bidang`)
      .selectOption("4");
    await page
      .locator(`#draft-${firstDraftId}-kegiatan`)
      .selectOption("9");
    await page
      .locator(`#draft-${firstDraftId}-tingkat`)
      .selectOption("1");
    await page
      .locator(`#draft-${firstDraftId}-partisipasi`)
      .selectOption("pilihan:4:9:1:252");

    await page
      .locator(`#draft-${firstDraftId}-academic-term`)
      .selectOption("2026-ganjil");
    await page
      .locator(`#draft-${firstDraftId}-nama`)
      .fill("Hibah Pengabdian Desa Mandiri");
    await page
      .locator(`#draft-${firstDraftId}-lokasi`)
      .fill("Banda Aceh, Aceh");

    await firstDraft
      .getByRole("button", { name: "Kirim ke Menunggu Verifikasi" })
      .click();

    await expect(draftCards).toHaveCount(1);

    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/assistant", { waitUntil: "load" });
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Asisten Input Official SKPI",
      }),
    ).toBeVisible();

    const activityCard = page.locator("[data-activity-id]").first();
    await expect(activityCard).toBeVisible();

    const copyNamaBtn = activityCard.locator('[data-copy-col="namaKegiatan"]');
    await copyNamaBtn.click();
    await expect(copyNamaBtn).toHaveText("Tersalin");
    expect(
      await page.evaluate(() => navigator.clipboard.readText()),
    ).toBe("Hibah Pengabdian Desa Mandiri");

    const copyLokasiBtn = activityCard.locator('[data-copy-col="lokasi"]');
    await copyLokasiBtn.click();
    await expect(copyLokasiBtn).toHaveText("Tersalin");
    expect(
      await page.evaluate(() => navigator.clipboard.readText()),
    ).toBe("Banda Aceh, Aceh");

    const submittedCheckbox = activityCard.getByRole("checkbox", {
      name: /Sudah disetor/i,
    });
    await submittedCheckbox.check();
    await expect(page.getByRole("status")).toContainText(
      "ditandai sudah disetor",
    );

    await page.reload({ waitUntil: "load" });
    await expect(
      page
        .locator("[data-activity-id]")
        .first()
        .getByRole("checkbox", { name: /Sudah disetor/i }),
    ).toBeChecked();
  });

  test("new activity page rejects >1MB PDF, supports quick search + multi-PDF submit", async ({
    page,
  }, testInfo) => {
    await registerStudent(page, testInfo, "new");

    await page.goto("/activities/new", { waitUntil: "load" });
    await expect(
      page.getByRole("heading", { level: 1, name: "Catat Kegiatan SKPI" }),
    ).toBeVisible();
    await expect(page.locator("#new-activity-quick-search")).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

    await page.locator("#new-pdf-upload").setInputFiles([
      {
        name: "terlalu-besar.pdf",
        mimeType: "application/pdf",
        buffer: makePdfBuffer("Oversized PDF", 1_048_600),
      },
    ]);

    await expect(page.locator('[role="alert"].alert-error')).toContainText(
      "1 MB",
    );

    await page.locator("#new-activity-quick-search").fill("252");
    await page.locator('[data-catalog-key="pilihan:4:9:1:252"]').click();
    await expect(page.locator("#new-activity-partisipasi")).toHaveValue(
      "pilihan:4:9:1:252",
    );

    await page.locator("#new-academic-term").selectOption("2026-ganjil");
    await page
      .locator("#new-nama-kegiatan")
      .fill("Pengabdian Teknologi Tepat Guna");
    await page.locator("#new-lokasi").fill("Darussalam, Banda Aceh");

    await page.locator("#new-pdf-upload").setInputFiles([
      {
        name: "sk-pengabdian.pdf",
        mimeType: "application/pdf",
        buffer: makePdfBuffer("New Activity Proof 1"),
      },
      {
        name: "sertifikat-pengabdian.pdf",
        mimeType: "application/pdf",
        buffer: makePdfBuffer("New Activity Proof 2"),
      },
    ]);

    await page
      .getByRole("button", { name: "Simpan & Unggah Bukti PDF" })
      .click();

    await expect(page.getByRole("status")).toContainText("Menunggu Verifikasi");
  });

  test("activities/new page meets fast LCP under 2500ms", async ({ page }) => {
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

    await page.goto("/activities/new", { waitUntil: "load" });
    await expect(
      page.getByRole("heading", { level: 1, name: "Catat Kegiatan SKPI" }),
    ).toBeVisible();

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

    console.log(`ACTIVITIES_NEW_LCP_MS=${Math.round(lcpMs)}`);
    expect(lcpMs).toBeGreaterThan(0);
    expect(lcpMs).toBeLessThan(2500);
  });
});
