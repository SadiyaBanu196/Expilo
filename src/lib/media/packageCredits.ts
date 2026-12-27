export interface MedicineImageCredit {
  id: string;
  localPath: string;
  title: string;
  sourceName: string;
  sourceUrl: string;
  author: string;
  license: string;
  licenseUrl: string;
}

export const MEDICINE_IMAGE_CREDITS: MedicineImageCredit[] = [
  {
    id: "azithromycin",
    localPath: "/images/medicines/azithromycin.jpg",
    title: "Azithromycin 250mg carton and blister pack",
    sourceName: "Wikimedia Commons",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Azithromycin_250mg.jpg",
    author: "Kristoferb",
    license: "CC BY-SA 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0",
  },
  {
    id: "epipen",
    localPath: "/images/medicines/epipen.jpg",
    title: "EpiPen (Epinephrine) Auto-Injector 0.3mg box",
    sourceName: "Wikimedia Commons",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Epi-Pen_(1).JPG",
    author: "Intropin",
    license: "CC BY 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by/3.0",
  },
  {
    id: "loratadine",
    localPath: "/images/medicines/loratadine-box.jpg",
    title: "Loratadine 10mg tablet foil package",
    sourceName: "Wikimedia Commons",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Fortune_NT-Alergi_tablet_(contains_Loratadine_10mg).jpg",
    author: "Mk2010",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
  },
  {
    id: "povidone-iodine",
    localPath: "/images/medicines/povidone-iodine.jpg",
    title: "Betadine (povidone-iodine) antiseptic bottle",
    sourceName: "Wikimedia Commons",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Betadine.jpg",
    author: "Aneta Crsová",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
  },
  {
    id: "ibuprofen",
    localPath: "/images/medicines/ibuprofen-bottle.jpg",
    title: "Ibuprofen tablets bottle",
    sourceName: "Wikimedia Commons",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Bottle_of_Ibuprofen_tablets_with_cap_removed_and_tablets_in_front.jpg",
    author: "Derrick Coetzee (User:Dcoetzee)",
    license: "CC0 1.0 (Public Domain)",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  },
  {
    id: "hydrocortisone",
    localPath: "/images/medicines/hydrocortisone.jpg",
    title: "Hydrocortisone Cream 1% tube and carton",
    sourceName: "Wikimedia Commons",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Medpride_Hydrocortisone_Cream1.jpg",
    author: "Valenzuela400",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
  },
  {
    id: "paracetamol",
    localPath: "/images/medicines/paracetamol.jpg",
    title: "Paracetamol carton package",
    sourceName: "Wikimedia Commons",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Paracetamol_serob.jpg",
    author: "Bamjos",
    license: "CC0 1.0 (Public Domain)",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  },
  {
    id: "cetirizine",
    localPath: "/images/medicines/cetirizine-pack.jpg",
    title: "Cetirizine 10mg blister pack and box",
    sourceName: "Wikimedia Commons",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Cetirizine_-_by_Danny_S.jpg",
    author: "Danny S.",
    license: "CC BY-SA 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0",
  },
  {
    id: "ors-packet",
    localPath: "/images/medicines/ors-packet.jpg",
    title: "Oral Rehydration Salts (ORS) sachet",
    sourceName: "Wikimedia Commons",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Oral_rehydration_salts_(ORS)_-_Packet.jpg",
    author: "Cjp24",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
  },
];

export const DEMO_MEDICINE_IMAGES: Record<string, string> = {
  demo_med_expired_disposal: "/images/medicines/azithromycin.jpg",
  demo_med_expiring_soon: "/images/medicines/epipen.jpg",
  demo_med_stock_unconfirmed: "/images/medicines/loratadine-box.jpg",
  demo_med_needs_review: "/images/medicines/povidone-iodine.jpg",
  demo_med_verified_safe: "/images/medicines/ibuprofen-bottle.jpg",
  demo_med_snoozed_item: "/images/medicines/hydrocortisone.jpg",
};

export interface ScannerExamplePackage {
  id: string;
  imagePath: string;
  name: string;
  creditId: string;
}

export const SCANNER_EXAMPLE_PACKAGES: ScannerExamplePackage[] = [
  {
    id: "ex-paracetamol",
    imagePath: "/images/medicines/paracetamol.jpg",
    name: "Paracetamol Carton",
    creditId: "paracetamol",
  },
  {
    id: "ex-ors",
    imagePath: "/images/medicines/ors-packet.jpg",
    name: "ORS Sachet",
    creditId: "ors-packet",
  },
  {
    id: "ex-cetirizine",
    imagePath: "/images/medicines/cetirizine-pack.jpg",
    name: "Cetirizine Blister",
    creditId: "cetirizine",
  },
  {
    id: "ex-hydrocortisone",
    imagePath: "/images/medicines/hydrocortisone.jpg",
    name: "Hydrocortisone Tube",
    creditId: "hydrocortisone",
  },
];
