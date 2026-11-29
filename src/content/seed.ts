/**
 * Fictitious seed data for the private preview.
 *
 * Lot codes start with DEMO- so they can never be mistaken for real production lots.
 * No public certificate, real best-before date or inspection reference is attached to
 * a simulated jar. Pickup points are invented and labelled "demo".
 */
import type { Localized } from "./types.js";

export type LotStatus = "released" | "awaiting_documents" | "on_hold" | "withdrawn";
export type ReportState = "verified" | "awaiting" | "on_hold" | "corrected";

export interface LotSeed {
  code: string;
  sku: string;
  status: LotStatus;
  reportState: ReportState;
  bestBefore: string; // YYYY-MM (fictitious)
  reportDate: string | null; // YYYY-MM-DD
  onHand: number;
  testedMaterial: Localized;
  packing: Localized;
  summary: Localized;
  correction: { date: string; note: Localized } | null;
  approvalOwner: string;
}

const demoMaterial: Localized = {
  bg: "Демо запис. Не е свързан с реална проба или лабораторен доклад.",
  en: "Demo record. Not linked to a real sample or laboratory report.",
};

export const lotSeeds: LotSeed[] = [
  {
    code: "DEMO-NP-050",
    sku: "NP-50-DEMO",
    status: "released",
    reportState: "verified",
    bestBefore: "2029-06",
    reportDate: "2026-11-20",
    onHand: 24,
    testedMaterial: demoMaterial,
    packing: {
      bg: "Демо: бурканчета 50 г, свързани с тази партида в склада.",
      en: "Demo: 50 g jars mapped to this lot in the warehouse.",
    },
    summary: {
      bg: "Фиктивно резюме за тестване на страницата. Реалното резюме ще описва какво е изследвано, кога и от коя лаборатория, на разбираем език.",
      en: "Fictitious summary for testing the page. The real summary will explain in plain language what was tested, when and by which laboratory.",
    },
    correction: null,
    approvalOwner: "demo",
  },
  {
    code: "DEMO-NP-048",
    sku: "NP-50-DEMO",
    status: "released",
    reportState: "corrected",
    bestBefore: "2029-03",
    reportDate: "2026-10-02",
    onHand: 3,
    testedMaterial: demoMaterial,
    packing: {
      bg: "Демо: последни бурканчета от по-стара партида.",
      en: "Demo: last jars from an older lot.",
    },
    summary: {
      bg: "Фиктивно резюме. Показва как изглежда коригиран доклад.",
      en: "Fictitious summary. Shows how a corrected report is displayed.",
    },
    correction: {
      date: "2026-11-12",
      note: {
        bg: "Демо корекция: поправена е датата на вземане на пробата. Резултатите не са променени.",
        en: "Demo correction: the sampling date was fixed. The results did not change.",
      },
    },
    approvalOwner: "demo",
  },
  {
    code: "DEMO-NP-051",
    sku: "NP-50-DEMO",
    status: "awaiting_documents",
    reportState: "awaiting",
    bestBefore: "2029-09",
    reportDate: null,
    onHand: 30,
    testedMaterial: demoMaterial,
    packing: { bg: "Демо: очаквана доставка.", en: "Demo: expected delivery." },
    summary: { bg: "", en: "" },
    correction: null,
    approvalOwner: "demo",
  },
  {
    code: "DEMO-NP-047",
    sku: "NP-50-DEMO",
    status: "on_hold",
    reportState: "on_hold",
    bestBefore: "2029-01",
    reportDate: "2026-09-15",
    onHand: 12,
    testedMaterial: demoMaterial,
    packing: { bg: "Демо: задържана партида.", en: "Demo: lot on hold." },
    summary: { bg: "", en: "" },
    correction: null,
    approvalOwner: "demo",
  },
];

export type DestType = "address" | "office" | "locker";

export interface Town {
  id: string;
  name: Localized;
  ranges: Array<[number, number]>;
}

export interface PickupPoint {
  id: string;
  type: Exclude<DestType, "address">;
  townId: string;
  name: Localized;
  address: Localized;
  hours: Localized;
  cod: boolean;
  active: boolean;
  /** Test fixture: listed as available, but rejected when the order is placed. */
  failsOnCommit?: boolean;
}

export const towns: Town[] = [
  { id: "sofia", name: { bg: "София", en: "Sofia" }, ranges: [[1000, 1999]] },
  { id: "plovdiv", name: { bg: "Пловдив", en: "Plovdiv" }, ranges: [[4000, 4099]] },
  { id: "varna", name: { bg: "Варна", en: "Varna" }, ranges: [[9000, 9099]] },
  { id: "burgas", name: { bg: "Бургас", en: "Burgas" }, ranges: [[8000, 8099]] },
  { id: "ruse", name: { bg: "Русе", en: "Ruse" }, ranges: [[7000, 7099]] },
  { id: "stara-zagora", name: { bg: "Стара Загора", en: "Stara Zagora" }, ranges: [[6000, 6099]] },
  { id: "pleven", name: { bg: "Плевен", en: "Pleven" }, ranges: [[5800, 5899]] },
  { id: "veliko-tarnovo", name: { bg: "Велико Търново", en: "Veliko Tarnovo" }, ranges: [[5000, 5099]] },
  { id: "blagoevgrad", name: { bg: "Благоевград", en: "Blagoevgrad" }, ranges: [[2700, 2799]] },
  { id: "shumen", name: { bg: "Шумен", en: "Shumen" }, ranges: [[9700, 9799]] },
];

const weekday: Localized = { bg: "пн–пт 9:00–19:00, сб 9:00–13:00", en: "Mon–Fri 9:00–19:00, Sat 9:00–13:00" };
const allDay: Localized = { bg: "денонощно", en: "24 hours" };

function pts(townId: string, bgTown: string, enTown: string, n: number): PickupPoint[] {
  const p = (s: number) => String(n * 10 + s).padStart(3, "0");
  return [
    {
      id: `OF-${p(1)}`,
      type: "office",
      townId,
      name: { bg: `Офис ${bgTown} Център (демо)`, en: `${enTown} Centre office (demo)` },
      address: { bg: `ул. Примерна ${n + 3}, ${bgTown}`, en: `${n + 3} Primerna St, ${enTown}` },
      hours: weekday,
      cod: true,
      active: true,
    },
    {
      id: `OF-${p(2)}`,
      type: "office",
      townId,
      name: { bg: `Офис ${bgTown} Изток (демо)`, en: `${enTown} East office (demo)` },
      address: { bg: `бул. Тестов ${n * 2 + 10}, ${bgTown}`, en: `${n * 2 + 10} Testov Blvd, ${enTown}` },
      hours: weekday,
      cod: true,
      active: true,
    },
    {
      id: `LK-${p(1)}`,
      type: "locker",
      townId,
      name: { bg: `Автомат ${bgTown} Гара (демо)`, en: `${enTown} Station locker (demo)` },
      address: { bg: `пл. Демо ${n + 1}, ${bgTown}`, en: `${n + 1} Demo Sq, ${enTown}` },
      hours: allDay,
      cod: false,
      active: true,
    },
    {
      id: `LK-${p(2)}`,
      type: "locker",
      townId,
      name: { bg: `Автомат ${bgTown} Парк (демо)`, en: `${enTown} Park locker (demo)` },
      address: { bg: `ул. Образец ${n + 7}, ${bgTown}`, en: `${n + 7} Obrazets St, ${enTown}` },
      hours: allDay,
      cod: false,
      active: n !== 1, // one inactive locker in Sofia to show "temporarily unavailable"
    },
  ];
}

export const pickupPoints: PickupPoint[] = [
  ...pts("sofia", "София", "Sofia", 1),
  {
    id: "LK-019",
    type: "locker",
    townId: "sofia",
    name: { bg: "Автомат София Тест (става недостъпен)", en: "Sofia Test locker (becomes unavailable)" },
    address: { bg: "ул. Проверка 9, София", en: "9 Proverka St, Sofia" },
    hours: allDay,
    cod: false,
    active: true,
    failsOnCommit: true,
  },
  ...pts("plovdiv", "Пловдив", "Plovdiv", 2),
  ...pts("varna", "Варна", "Varna", 3),
  ...pts("burgas", "Бургас", "Burgas", 4),
  ...pts("ruse", "Русе", "Ruse", 5),
  ...pts("stara-zagora", "Стара Загора", "Stara Zagora", 6),
  ...pts("pleven", "Плевен", "Pleven", 7),
  ...pts("veliko-tarnovo", "Велико Търново", "Veliko Tarnovo", 8),
  ...pts("blagoevgrad", "Благоевград", "Blagoevgrad", 9),
  ...pts("shumen", "Шумен", "Shumen", 10),
];
