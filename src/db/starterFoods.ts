import type { Food } from './types';

/**
 * Foods the owner asked to have in "Meus alimentos" (v7). Macros per portion, from label data
 * and TACO: typical values for common supermarket brands; check the package if it differs.
 */
type StarterFood = Pick<Food, 'name' | 'portion' | 'protein' | 'carbs' | 'fat' | 'alcohol'>;

export const STARTER_FOODS_V7: StarterFood[] = [
  // Seara/Sadia sliced smoked turkey breast: ~87–100 kcal, 18 g P per 100 g.
  { name: 'Peito de peru fatiado (Sadia/Seara)', portion: '40 g (≈ 3 fatias)', protein: 7.2, carbs: 0.6, fat: 0.6, alcohol: 0 },
  // Commercial whole-wheat sliced bread (Wickbold/Pullman): ~120 kcal per 2 slices (50 g).
  { name: 'Pão integral fatiado', portion: '1 fatia (25 g)', protein: 2.8, carbs: 10.5, fat: 0.8, alcohol: 0 },
  // TACO muçarela per 100 g: 22.6 P, 3.0 C, 25.2 G.
  { name: 'Queijo mussarela', portion: '1 fatia (15 g)', protein: 3.4, carbs: 0.5, fat: 3.8, alcohol: 0 },
  // Heinz label: 1 tablespoon (12 g) ≈ 13–14 kcal.
  { name: 'Ketchup', portion: '1 colher de sopa (12 g)', protein: 0.2, carbs: 3.1, fat: 0, alcohol: 0 },
  // Regular requeijão cremoso: ~78 kcal per tablespoon (30 g).
  { name: 'Requeijão cremoso', portion: '1 colher de sopa (30 g)', protein: 2.7, carbs: 0.9, fat: 7.2, alcohol: 0 },
];

/**
 * Beers per 100 ml (v8), logged in fractions (350 ml can = 3,5). Alcohol in grams =
 * ml × ABV × 0.789: Pilsen ~4.8% ABV ≈ 3.8 g, ~42 kcal; standard IPA ~6.5% ≈ 5.1 g, ~57 kcal.
 */
export const STARTER_FOODS_V8: StarterFood[] = [
  { name: 'Cerveja Pilsen', portion: '100 ml', protein: 0.4, carbs: 3.2, fat: 0, alcohol: 3.8 },
  { name: 'Cerveja IPA', portion: '100 ml', protein: 0.6, carbs: 4.5, fat: 0, alcohol: 5.1 },
];

/** Owner's label values per 100 g (v9); logged in fractions (30 g = 0,3). Fat read as 1,1 g. */
export const STARTER_FOODS_V9: StarterFood[] = [
  { name: 'Pipoca caramelizada Pipoka', portion: '100 g', protein: 0.8, carbs: 57, fat: 1.1, alcohol: 0 },
];

/**
 * Kids' party classics per unit (v10), owner asked. Party-size typical values from TACO per 100 g
 * scaled to the usual unit weight (salgadinho ≈ 20–25 g, docinho ≈ 15 g); homemade varies ±20%.
 */
export const STARTER_FOODS_V10: StarterFood[] = [
  { name: 'Mini hambúrguer (festa)', portion: '1 unidade (≈ 40 g)', protein: 5, carbs: 12, fat: 4.5, alcohol: 0 },
  { name: 'Coxinha (festa)', portion: '1 unidade (≈ 25 g)', protein: 2.4, carbs: 8.6, fat: 3, alcohol: 0 },
  { name: 'Bolinha de queijo (festa)', portion: '1 unidade (≈ 20 g)', protein: 1.6, carbs: 6, fat: 4, alcohol: 0 },
  { name: 'Empadinha (festa)', portion: '1 unidade (≈ 25 g)', protein: 1.8, carbs: 8.8, fat: 5.8, alcohol: 0 },
  { name: 'Risole (festa)', portion: '1 unidade (≈ 25 g)', protein: 2, carbs: 7.5, fat: 3.5, alcohol: 0 },
  { name: 'Quibe (festa)', portion: '1 unidade (≈ 25 g)', protein: 3, carbs: 5, fat: 3.3, alcohol: 0 },
  { name: 'Brigadeiro', portion: '1 unidade (≈ 15 g)', protein: 0.6, carbs: 9.5, fat: 2.3, alcohol: 0 },
  { name: 'Beijinho', portion: '1 unidade (≈ 15 g)', protein: 0.6, carbs: 9, fat: 2.5, alcohol: 0 },
  { name: 'Cajuzinho', portion: '1 unidade (≈ 15 g)', protein: 1.3, carbs: 8, fat: 3.2, alcohol: 0 },
  { name: 'Docinho de festa (outros)', portion: '1 unidade (≈ 15 g)', protein: 0.7, carbs: 9.5, fat: 2.2, alcohol: 0 },
  { name: 'Bolo de aniversário', portion: '1 fatia (≈ 100 g)', protein: 4, carbs: 50, fat: 15, alcohol: 0 },
  { name: 'Refrigerante', portion: '100 ml', protein: 0, carbs: 10.6, fat: 0, alcohol: 0 },
];

/**
 * Owner asked (v11): ready-to-eat garlic-and-oil pasta, normal oil/garlic, per 100 g cooked. Cooked
 * spaghetti (USDA: 5.8 P, 30.9 C, 0.9 G) + ~5 g olive oil + ~3 g garlic per 100 g ≈ 206 kcal.
 */
export const STARTER_FOODS_V11: StarterFood[] = [
  { name: 'Macarrão alho e óleo 100g', portion: '100 g (cozido, pronto)', protein: 5.9, carbs: 32, fat: 6, alcohol: 0 },
];

/**
 * Owner's foods from screenshots of another tracking app (v12). Converted to 100 g from the shown
 * serving (recipes: whole-recipe totals ÷ recipe weight); the chicken wing drumette stays per unit.
 */
export const STARTER_FOODS_V12: StarterFood[] = [
  { name: 'Coxinha da asa (unidade)', portion: '1 unidade (35 g)', protein: 9.5, carbs: 0, fat: 3.5, alcohol: 0 },
  { name: 'Frango curry 100g', portion: '100 g', protein: 27.4, carbs: 5.1, fat: 7.9, alcohol: 0 },
  { name: 'Acém na pressão 100g', portion: '100 g', protein: 22.7, carbs: 1.1, fat: 12.5, alcohol: 0 },
  { name: 'Taco chicken 100g', portion: '100 g', protein: 20.5, carbs: 1.6, fat: 4, alcohol: 0 },
  { name: 'Shakshuka 100g', portion: '100 g', protein: 5.9, carbs: 4.6, fat: 3.9, alcohol: 0 },
  { name: 'Iogurte Salubi morango 100g', portion: '100 g', protein: 2.9, carbs: 11.5, fat: 3.8, alcohol: 0 },
  { name: 'Molho bolonhesa 100g', portion: '100 g', protein: 19.6, carbs: 1, fat: 12.5, alcohol: 0 },
  { name: 'Lagarto na pressão 100g', portion: '100 g', protein: 22.4, carbs: 2.8, fat: 5.6, alcohol: 0 },
  { name: "Jardineira de legumes Member's Mark 100g", portion: '100 g', protein: 2.4, carbs: 12.3, fat: 0, alcohol: 0 },
  { name: "Pipoca de chocolate Member's Mark 100g", portion: '100 g', protein: 2.9, carbs: 76.8, fat: 14.3, alcohol: 0 },
  { name: 'Queijo Santo Casamenteiro 100g', portion: '100 g', protein: 12, carbs: 2.3, fat: 33, alcohol: 0 },
];

/**
 * Owner's sandwich (v13), whole-sandwich totals from a screenshot. The source says ~235 kcal; the
 * app shows 227 because kcal always comes from the macros (4/4/9).
 */
export const STARTER_FOODS_V13: StarterFood[] = [
  { name: 'Sanduíche', portion: '1 unidade', protein: 16.2, carbs: 24.6, fat: 7.1, alcohol: 0 },
];

/**
 * Owner's homemade barbecue (v14), per 100 g of finished sauce. Carbs: 1 L peach nectar 105 g
 * (21 g/200 ml) + 400 g Heinz barbecue 108 g (~27%) + 200 g honey 168 g (TACO 84%) = 381 g.
 * Start ≈ 1489 ml / 1640 g; reduced to 65% of the volume = 521 g of water lost → ≈ 1119 g.
 */
export const STARTER_FOODS_V14: StarterFood[] = [
  { name: 'Molho barbecue caseiro 100g', portion: '100 g', protein: 0, carbs: 34, fat: 0, alcohol: 0 },
];

/**
 * Cheeses, cold cuts, breads and ketchup the owner asked for (v15), all per 100 g. Typical values
 * from labels and food databases; brands vary. The v7 per-slice/spoon versions stay as they are.
 */
export const STARTER_FOODS_V15: StarterFood[] = [
  { name: 'Queijo brie 100g', portion: '100 g', protein: 20.8, carbs: 0.5, fat: 27.7, alcohol: 0 },
  // TACO.
  { name: 'Queijo mussarela 100g', portion: '100 g', protein: 22.6, carbs: 3, fat: 25.2, alcohol: 0 },
  { name: 'Queijo gorgonzola 100g', portion: '100 g', protein: 20, carbs: 1, fat: 30, alcohol: 0 },
  // Same as v12 (matches the Cruzília listing): only comes back if it had been deleted.
  { name: 'Queijo Santo Casamenteiro 100g', portion: '100 g', protein: 12, carbs: 2.3, fat: 33, alcohol: 0 },
  // The cured cold cut (Perdigão copa fatiada), not the raw pork cut (~200 kcal).
  { name: 'Copa lombo curada fatiada 100g', portion: '100 g', protein: 32, carbs: 0, fat: 25, alcohol: 0 },
  { name: 'Braseola 100g', portion: '100 g', protein: 32, carbs: 0.5, fat: 2.5, alcohol: 0 },
  // Seara label, 40 g × 2.5.
  { name: 'Salame italiano 100g', portion: '100 g', protein: 27.5, carbs: 2, fat: 27.5, alcohol: 0 },
  // v7 values (40 g) scaled.
  { name: 'Peito de peru 100g', portion: '100 g', protein: 18, carbs: 1.5, fat: 1.5, alcohol: 0 },
  // Wickbold white loaf; a slice is ~25 g.
  { name: 'Pão de forma branco (fatiado) 100g', portion: '100 g (≈ 4 fatias)', protein: 8.3, carbs: 52, fat: 2.3, alcohol: 0 },
  { name: 'Pão de trigo comercial 100g', portion: '100 g', protein: 10.4, carbs: 49.5, fat: 3.4, alcohol: 0 },
  // Average of three bakery "pão caseiro" listings (260–293 kcal).
  { name: 'Pão de trigo caseiro 100g', portion: '100 g', protein: 7.2, carbs: 54.3, fat: 3.5, alcohol: 0 },
  { name: 'Ketchup 100g', portion: '100 g', protein: 1.2, carbs: 26, fat: 0, alcohol: 0 },
];

/**
 * Dry table wine per 100 ml (v16), owner asked; a glass of 150 ml = 1,5. 13% ABV × 0.789 ≈ 10.3 g
 * alcohol, ~83 kcal (red and white are close). Sweet wine ("suave") has much more sugar.
 */
export const STARTER_FOODS_V16: StarterFood[] = [
  { name: 'Vinho seco', portion: '100 ml', protein: 0.1, carbs: 2.6, fat: 0, alcohol: 10.3 },
];

/**
 * Panettone per 100 g (v17), owner asked. Bauducco values: fruit = the 80 g label portion
 * (36 C / 5 P / 10 G, 254 kcal) × 1.25; chocolate chips = the Chocottone 400 g listing (391 kcal).
 */
export const STARTER_FOODS_V17: StarterFood[] = [
  { name: 'Panetone 100g', portion: '100 g', protein: 6.3, carbs: 45, fat: 12.5, alcohol: 0 },
  { name: 'Chocotone 100g', portion: '100 g', protein: 7, carbs: 48, fat: 19, alcohol: 0 },
];

/**
 * Owner's tasting menu (v18): 80% of an estimate from another AI chat (65 P / 157 C / 62 G, with
 * half the karaage). That estimate said 1456 kcal (80% = 1165); the macros (4/4/9) give 1157.
 */
export const STARTER_FOODS_V18: StarterFood[] = [
  { name: 'Menu degustação Izakaya Nankin (80%)', portion: '1 menu (já com 80%)', protein: 52, carbs: 125.6, fat: 49.6, alcohol: 0 },
];

/**
 * Peanut torrone, 20 g portion (v19): the owner gave 81 kcal; the macros are an estimate that adds up
 * to it, from Montevérgine listings (10 g: 0.6 P / 6.8 C / 1 G; 100 g: 5 P / 77 C, 417 kcal).
 */
export const STARTER_FOODS_V19: StarterFood[] = [
  { name: 'Torrone 20g', portion: '1 porção (20 g)', protein: 1.2, carbs: 14.5, fat: 2, alcohol: 0 },
];

/**
 * Negroni, standard 90 ml serve (v20), owner asked for the bottled Tanqueray one. US label (24.9% ABV):
 * 85 kcal and 6.4 g carbs per 1.5 fl oz (44.4 ml), × 2.03. Alcohol = 90 × 0.249 × 0.789 ≈ 17.7 g.
 * The UK bottle is weaker (17.5%, ~143 kcal per 90 ml).
 */
export const STARTER_FOODS_V20: StarterFood[] = [
  { name: 'Negroni 90ml', portion: '1 dose (90 ml)', protein: 0, carbs: 13, fat: 0, alcohol: 17.7 },
];

/**
 * Cooked rice per 100 g (v21), owner asked. White = TACO "arroz tipo 1 cozido" (128 kcal there; 4/4/9
 * gives 124). À grega = FatSecret generic (121 kcal), mid-range: recipes and brands go from 81 to 166.
 */
export const STARTER_FOODS_V21: StarterFood[] = [
  { name: 'Arroz branco cozido 100g', portion: '100 g', protein: 2.5, carbs: 28.1, fat: 0.2, alcohol: 0 },
  { name: 'Arroz à grega 100g', portion: '100 g', protein: 2.5, carbs: 22.3, fat: 2.3, alcohol: 0 },
];

/**
 * The owner's "penne à bolonhesa tradicional" recipe (v23) as two foods, per 100 g ready to eat.
 * Pasta = USDA cooked pasta. Sauce = sum of the raw ingredients (670 g beef at ~8% fat, 250 g pancetta at
 * 53% fat, vegetables, passata, extract, 67 g olive oil, 250 ml whole milk, wine, light broth):
 * ~176 P / 64.5 C / 265 G (~3350 kcal) over an estimated 1.7 kg of finished sauce; wine alcohol taken as
 * evaporated, parmesan not included. "Tradicional" sets it apart from the owner's leaner "Molho bolonhesa 100g".
 */
export const STARTER_FOODS_V23: StarterFood[] = [
  { name: 'Macarrão grano duro cozido 100g', portion: '100 g cozido', protein: 5.8, carbs: 30.9, fat: 0.9, alcohol: 0 },
  { name: 'Molho bolonhesa tradicional 100g', portion: '100 g', protein: 10.4, carbs: 3.8, fat: 15.6, alcohol: 0 },
];

/**
 * v24: the owner made that sauce with 250 g of "bacon de pernil" (lean, from the leg) instead of pancetta.
 * Bacon at 17 P / 1 C / 13 G per 100 g, near the lean brands on FatSecret (Suinco 153 kcal, Calemba 148;
 * fattier ones reach ~400). New total ~195 P / 67 C / 165 G (~2530 kcal), same estimated 1.7 kg of sauce.
 */
export const BOLOGNESE_V24 = {
  name: 'Molho bolonhesa tradicional 100g',
  from: { protein: 10.4, carbs: 3.8, fat: 15.6 },
  to: { protein: 11.5, carbs: 3.9, fat: 9.7 },
};

/**
 * v25: same recipe with 1 kg of ground beef instead of 670 g: +330 g at 19.5 P / 8 G per 100 g. New total
 * ~259 P / 67 C / 191 G (~3030 kcal) over ~1.94 kg of sauce (beef keeps ~73% of its raw weight).
 */
export const BOLOGNESE_V25 = {
  name: BOLOGNESE_V24.name,
  from: BOLOGNESE_V24.to,
  to: { protein: 13.4, carbs: 3.5, fat: 9.9 },
};

/**
 * The same recipe already mixed (v26), per 100 g: all the v25 sauce (~1.94 kg) with the 800 g of dry penne,
 * ~1.85 kg cooked (v23 pasta values). Total ~367 P / 639 C / 208 G (~5900 kcal) over ~3.79 kg. No parmesan.
 */
export const STARTER_FOODS_V26: StarterFood[] = [
  { name: 'Penne à bolonhesa tradicional 100g', portion: '100 g com molho', protein: 9.7, carbs: 16.9, fat: 5.5, alcohol: 0 },
];

/** Grated parmesan per 100 g (v27), owner asked. TACO "queijo, parmesão" (453 kcal there; 4/4/9 gives 451). */
export const STARTER_FOODS_V27: StarterFood[] = [
  { name: 'Queijo parmesão ralado 100g', portion: '100 g', protein: 35.6, carbs: 1.7, fat: 33.5, alcohol: 0 },
];

/**
 * The owner's chicken curry mixed with its rice, per 100 g (v28). Recipe totals 317 P / 359 C / 89 G
 * (3610 kcal) over an estimated 3.2 kg ready to eat. That estimate says 113 kcal; the app shows 110
 * because kcal always comes from the macros (4/4/9).
 */
export const STARTER_FOODS_V28: StarterFood[] = [
  { name: 'Arroz com frango curry', portion: '100 g', protein: 9.9, carbs: 11.2, fat: 2.8, alcohol: 0 },
];

/**
 * The owner's two "fitness" penne bolognese recipes, per 100 g ready to eat (v29), macros given by the owner.
 * Estimate from 2027-01-02, without parmesan; the owner will correct them in the app with the pot's real weight,
 * so a later migration must not overwrite them. Alcohol 0 confirmed by the owner.
 */
export const STARTER_FOODS_V29: StarterFood[] = [
  { name: 'Penne Bolonhesa Fitness Seleta', portion: '100 g pronto para comer', protein: 11, carbs: 11.7, fat: 3.3, alcohol: 0 },
  { name: 'Penne Bolonhesa Fitness Legumes Inteiros', portion: '100 g pronto para comer', protein: 10.7, carbs: 10.4, fat: 3.3, alcohol: 0 },
];

/** Adds the foods whose name isn't saved yet (case-insensitive). */
export function missingStarterFoods(existingNames: string[], now: number, list: StarterFood[] = STARTER_FOODS_V7, tag = 'v7'): Food[] {
  const have = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  return list.filter((f) => !have.has(f.name.toLowerCase())).map((f, i) => ({
    ...f,
    id: `food_${tag}_${i}`,
    favorite: 0,
    usedCount: 0,
    createdAt: now,
  }));
}
