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
