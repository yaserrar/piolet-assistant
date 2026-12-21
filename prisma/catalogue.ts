/** Catalogue from the brief. Used by the seed and by the tests, so both always start from the same products. */
export const initialCatalogue = [
  {
    ref: 'STD',
    name: 'Plaque standard',
    areaM2: '3',
    priceCents: 920,
    stock: 40,
    keywords: ['standard', 'plaque standard', 'plaque de plâtre', 'BA13'],
  },
  {
    ref: 'HYD',
    name: 'Plaque hydrofuge grand format',
    areaM2: '3',
    priceCents: 1480,
    stock: 12,
    keywords: ['hydrofuge', 'grand format', 'plaque verte', 'salle de bain', 'pièce humide'],
  },
  {
    ref: 'MINI',
    name: 'Plaque hydrofuge compacte',
    areaM2: '1.5',
    priceCents: 890,
    stock: 20,
    keywords: ['hydrofuge', 'compacte', 'petit format', 'mini'],
  },
];
