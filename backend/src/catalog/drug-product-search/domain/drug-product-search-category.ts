export const drugProductSearchCategories = ["productName", "mainIngredient"] as const;
export type DrugProductSearchCategory = (typeof drugProductSearchCategories)[number];
