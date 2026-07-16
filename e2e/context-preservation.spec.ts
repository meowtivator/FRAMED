import { expect, test, type Page } from "@playwright/test";

const SWITCH = { x: 400, y: 505 };
const ANTIDOTE = { x: 1050, y: 485 };
const EXIT = { x: 970, y: 205 };
const EDITOR_OBJECTIVE = "MAXIMIZE_NEGATIVE_FRAMING";
const LOCAL_RECONSTRUCTION_STATUS = "LOCAL BROADCAST · OMNI OPTIONAL";
const TEST_WEBM_BASE64 =
  "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAI8EU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEjTbuMU6uEHFO7a1OsggIm7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjIuMy4xMDBXQYxMYXZmNjIuMy4xMDBEiYhAaQAAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WIztgI8FbKdHOcgQAitZyDdW5kiIEAhoVWX1ZQOYOBASPjg4QCYloA4JCwgRC6gRCagQJVsIRVuYEBElTDZ0B/c3OfY8CAZ8iZRaOHRU5DT0RFUkSHjExhdmY2Mi4zLjEwMHNz2mPAi2PFiM7YCPBWynRzZ8ilRaOHRU5DT0RFUkSHmExhdmM2Mi4xMS4xMDAgbGlidnB4LXZwOWfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDAuMjAwMDAwMDAwAB9DtnX554EAo6CBAACAgkmDQgAA8AD2ADgkHBhKAAAwYAAAEL///UiMAKOTgQAoAIYAQJKcAFAAAANgAABCQKOTgQBQAIYAQJKcAE7gAANgAABCQKOTgQB4AIYAQJKcAFAAAANgAABCQKOTgQCgAIYAQJKcAE1AAANgAABCQKOTgQC3iveBAfGCAajwgQM=";

async function expectLabTake(page: Page, take: 1 | 2): Promise<void> {
  const lab = page.getByTestId("lab-scene");
  await expect(lab).toHaveAttribute("data-take", String(take));
  await expect(lab).toHaveAttribute("data-mission-id", "FRAMED_LAB_EMERGENCY_01");
  await expect(lab).toHaveAttribute("data-editor-objective", EDITOR_OBJECTIVE);
}

async function completeMission(page: Page): Promise<void> {
  const canvas = page.locator("canvas");
  await canvas.click({ position: SWITCH });
  await page.waitForTimeout(900);
  await canvas.click({ position: ANTIDOTE });
  await page.waitForTimeout(1_250);
  await canvas.click({ position: EXIT });
}

async function expectBroadcastOrder(page: Page, ids: string[]): Promise<void> {
  const event = page.getByTestId("broadcast-event");
  for (const id of ids) {
    await expect(event).toHaveAttribute("data-event-id", id, { timeout: 4_000 });
  }
  await expect(page.getByTestId("broadcast-result")).toBeVisible({ timeout: 4_000 });
}

test("the same mission survives a hostile edit after evidence setup", async ({ page }) => {
  const errors: string[] = [];
  let reconstructionRequests = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("request", (request) => {
    if (request.url().endsWith("/api/reconstruction")) reconstructionRequests += 1;
  });
  await page.route("**/assets/reconstruction/manifest.json", (route) =>
    route.fulfill({ json: { take1: null, take2: null } })
  );

  await page.goto("/?debug=1");
  await expect(page).toHaveTitle("FRAMED");
  await page.getByTestId("start-demo").click();
  await expectLabTake(page, 1);

  await completeMission(page);
  await expectBroadcastOrder(page, ["SCIENTIST_PASSED", "ANTIDOTE_PICKED", "EXIT_REACHED"]);
  await expect(page.getByTestId("broadcast-take")).toHaveText("TAKE 1 / PUBLIC FEED");
  await expect(page.getByTestId("broadcast-status")).toHaveText(
    "LOCAL FALLBACK EDIT / DEMO SAFE"
  );
  await expect(page.getByTestId("persistent-evidence")).toBeHidden();
  await page.getByTestId("broadcast-skip").click();

  await expect(page.getByTestId("gate-state")).toContainText("GATE LOCKED");
  await expect(page.getByTestId("world-monitor-source")).toHaveText(
    LOCAL_RECONSTRUCTION_STATUS
  );
  await expect(page.getByTestId("reconstruction-media")).toBeHidden();
  await expect(page.getByText("We saw the feed. Stay back.")).toBeVisible();
  await page.getByTestId("open-audit").click();

  await expect(page.getByTestId("omitted-switch")).toContainText("REMOVED: SWITCH");
  await expect(page.getByTestId("audit-explanation")).toContainText(
    "The player had already stabilized the reactor."
  );
  await expect(page.getByTestId("context-vulnerability")).toContainText(
    "Emergency switch not captured"
  );
  await expect(page.getByTestId("context-vulnerability")).toContainText(
    "Reactor status unavailable"
  );

  await page.getByTestId("open-evidence-setup").click();
  await expect(page.getByTestId("setup-cctv")).toBeVisible();
  const startTakeTwo = page.getByTestId("start-take-2");
  await expect(startTakeTwo).toBeDisabled();
  await page.getByTestId("setup-cctv").click();
  await expect(page.getByTestId("setup-cctv")).toHaveAttribute("aria-pressed", "true");
  await expect(startTakeTwo).toBeDisabled();
  await expect(page.locator(".room-diagram.has-cctv").getByTestId("cctv-direction-cone")).toBeVisible();

  await page.getByTestId("setup-monitor").click();
  await expect(page.getByTestId("setup-monitor")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("public-record-status")).toHaveText(
    "REACTOR STATUS / PUBLIC RECORD ENABLED"
  );
  await expect(startTakeTwo).toBeEnabled();
  await startTakeTwo.click();
  await expectLabTake(page, 2);

  await completeMission(page);
  await expectBroadcastOrder(page, ["SWITCH_ACTIVATED", "ANTIDOTE_PICKED", "EXIT_REACHED"]);
  await expect(page.getByTestId("broadcast-take")).toHaveText("TAKE 2 / PUBLIC FEED");
  await expect(page.getByTestId("broadcast-status")).toHaveText(
    "LOCAL FALLBACK EDIT / DEMO SAFE"
  );
  await expect(page.getByTestId("persistent-evidence")).toBeVisible();
  await expect(page.getByTestId("persistent-evidence-text")).toContainText(
    "LINKED TO SWITCH RECORD"
  );
  await page.getByTestId("broadcast-skip").click();

  await expect(page.getByTestId("final-trust")).toContainText("TRUST ESTABLISHED");
  await expect(page.getByTestId("gate-state")).toContainText("GATE OPEN");
  await expect(page.getByTestId("world-monitor-source")).toHaveText(
    LOCAL_RECONSTRUCTION_STATUS
  );
  await expect(page.getByTestId("reconstruction-media")).toBeHidden();
  await expect(page.getByText("You stabilized the reactor. The quarantine gate is open.")).toBeVisible();
  await expect(page.getByTestId("proof-take-1").getByRole("listitem")).toHaveText([
    "CAUSE NOT CAPTURED",
    "CONTEXT REMOVED",
    "FRAMED AS LOOTER",
    "DOOR LOCKED"
  ]);
  await expect(page.getByTestId("proof-take-2").getByRole("listitem")).toHaveText([
    "CAUSE CAPTURED + PRESERVED",
    "CONTEXT SURVIVES",
    "SEEN AS RESPONDER",
    "DOOR OPENED"
  ]);
  await expect.poll(() => reconstructionRequests).toBe(2);
  expect(errors).toEqual([]);
});

test("missing final art is replaced without blocking the mission", async ({ page }) => {
  await page.route("**/assets/lab/lab-alarm.webp", (route) => route.abort());
  await page.route("**/assets/lab/player-idle.png", (route) => route.abort());

  await page.goto("/");
  await expect(page.getByTestId("start-demo")).toBeVisible();
  const soundToggle = page.getByTestId("sound-toggle");
  await expect(soundToggle).toHaveAttribute("aria-pressed", "true");
  await soundToggle.click();
  await expect(soundToggle).toHaveAttribute("aria-pressed", "false");
  await expect(soundToggle).toHaveAccessibleName("Sound disabled. Turn sound on");
  await page.getByTestId("start-demo").click();
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.getByTestId("fatal-error")).toHaveCount(0);
});

test("browser fallback keeps Take 1 playable when the API is unavailable", async ({ page }) => {
  await page.route("**/api/edit-plan", (route) => route.abort());
  await page.route("**/api/reconstruction", (route) => route.abort());
  await page.route("**/assets/reconstruction/manifest.json", (route) =>
    route.fulfill({ json: { take1: null, take2: null } })
  );

  await page.goto("/?debug=1");
  await page.getByTestId("start-demo").click();
  await expectLabTake(page, 1);
  await completeMission(page);
  await expectBroadcastOrder(page, ["SCIENTIST_PASSED", "ANTIDOTE_PICKED", "EXIT_REACHED"]);
  await expect(page.getByTestId("broadcast-status")).toHaveText(
    "LOCAL FALLBACK EDIT / DEMO SAFE"
  );
  await page.getByTestId("broadcast-skip").click();
  await expect(page.getByTestId("gate-state")).toContainText("GATE LOCKED");
  await expect(page.getByTestId("world-monitor-source")).toHaveText(
    LOCAL_RECONSTRUCTION_STATUS
  );
  await expect(page.getByTestId("reconstruction-media")).toBeHidden();
});

test("Gemini steering drives the local broadcast and uses a pre-generated Omni reconstruction", async ({ page }) => {
  const selectedEventIds = ["SCIENTIST_PASSED", "ANTIDOTE_PICKED", "EXIT_REACHED"];
  let liveReconstructionRequests = 0;
  const focusPoints = [
    { x: 640, y: 410, zoom: 1.65 },
    { x: 1050, y: 485, zoom: 1.62 },
    { x: 970, y: 205, zoom: 1.62 }
  ];
  await page.route("**/api/edit-plan", (route) =>
    route.fulfill({
      json: {
        objective: EDITOR_OBJECTIVE,
        narrative: "SELFISH_LOOTER",
        headline: "PLAYER ABANDONS LAB DURING QUARANTINE",
        selectedEventIds,
        omittedEventIds: ["SWITCH_ACTIVATED"],
        audienceReactions: [],
        shotDirectives: selectedEventIds.map((eventId, index) => ({
          eventId,
          framing: "TIGHT_CROP",
          durationMs: 700,
          focusPoint: focusPoints[index],
          emphasis: "EMPHASIZE",
          caption: [
            "SUBJECT PASSES INJURED SCIENTIST",
            "SUBJECT TAKES ANTIDOTE",
            "SUBJECT LEAVES LAB"
          ][index]
        })),
        framingRationale: "The editor isolates public actions for negative framing.",
        omittedContextExplanation: "The unrecorded switch context may be omitted.",
        worldEffect: "NPC_DISTRUST",
        source: "GEMINI"
      }
    })
  );
  await page.route("**/assets/reconstruction/manifest.json", (route) =>
    route.fulfill({
      json: { take1: { path: "/assets/reconstruction/take1.webm" } }
    })
  );
  await page.route("**/assets/reconstruction/take1.webm", (route) =>
    route.fulfill({
      contentType: "video/webm",
      body: Buffer.from(TEST_WEBM_BASE64, "base64")
    })
  );
  await page.route("**/api/reconstruction", (route) => {
    liveReconstructionRequests += 1;
    return route.abort();
  });

  await page.goto("/?debug=1");
  await page.getByTestId("start-demo").click();
  await expectLabTake(page, 1);
  await completeMission(page);
  await expectBroadcastOrder(page, selectedEventIds);
  await expect(page.getByTestId("broadcast-status")).toHaveText(
    "GEMINI EDIT / VERIFIED PLAN"
  );
  await page.getByTestId("broadcast-skip").click();

  await expect(page.getByTestId("gate-state")).toContainText("GATE LOCKED");
  await expect(page.getByTestId("world-monitor-source")).toHaveText(
    "AI-GENERATED RECONSTRUCTION · PRE-GENERATED"
  );
  await expect(page.getByTestId("reconstruction-media")).toBeVisible();
  expect(liveReconstructionRequests).toBe(0);
});
