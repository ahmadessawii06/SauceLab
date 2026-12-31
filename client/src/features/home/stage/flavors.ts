/** Art direction per approved product. Colours are illustrative, not product measurements. */
export type Garnish = 'chili' | 'basil' | 'tomato' | 'garlic' | 'lemon' | 'pepper' | 'honey' | 'paprika' | 'oregano';
export type Flavor = { background: string; ink: string; text: string; sauce: string; garnish: readonly [Garnish, Garnish, Garnish] };

const dark = '#2b0d0c', light = '#fff6e6';
export const flavors = {
  'hot-chili': { background: '#ffc48a', ink: '#b80f1d', text: dark, sauce: '#a81408', garnish: ['chili', 'garlic', 'tomato'] },
  mustard: { background: '#8c1022', ink: '#ffcf1f', text: light, sauce: '#d99a00', garnish: ['honey', 'basil', 'lemon'] },
  'hot-ketchup': { background: '#b9dc7c', ink: '#a80f1c', text: '#1f2a10', sauce: '#b01009', garnish: ['chili', 'tomato', 'garlic'] },
  mayonnaise: { background: '#2443a8', ink: '#fff1cf', text: light, sauce: '#eadfb8', garnish: ['lemon', 'garlic', 'basil'] },
  barbecue: { background: '#f39a3d', ink: '#4a150b', text: dark, sauce: '#541505', garnish: ['honey', 'paprika', 'garlic'] },
  'thousand-island': { background: '#1f5a43', ink: '#ffb27d', text: light, sauce: '#dd8150', garnish: ['tomato', 'basil', 'lemon'] },
  ketchup: { background: '#ffb9ab', ink: '#b30d1c', text: dark, sauce: '#b3120a', garnish: ['tomato', 'basil', 'garlic'] },
  amba: { background: '#155e63', ink: '#ffc233', text: light, sauce: '#d98a06', garnish: ['lemon', 'garlic', 'pepper'] },
  'sweet-chili': { background: '#ffd84f', ink: '#c9240f', text: dark, sauce: '#c22c0a', garnish: ['chili', 'honey', 'garlic'] },
  mexicano: { background: '#e8542f', ink: '#ffe08a', text: light, sauce: '#7d1c08', garnish: ['tomato', 'oregano', 'chili'] },
} as const satisfies Readonly<Record<string, Flavor>>;
export type FlavorId = keyof typeof flavors;
export const flavorOrder = Object.keys(flavors) as FlavorId[];

export const garnishUrl: Readonly<Record<Garnish, string>> = {
  chili: '/assets/home-motion/chili-basil.webp',
  basil: '/assets/home-motion/basil.webp',
  tomato: '/assets/home-motion/tomato-slice.webp',
  garlic: '/assets/product-details/ingredients/fresh_garlic.webp',
  lemon: '/assets/product-details/ingredients/lemon_juice.webp',
  pepper: '/assets/product-details/ingredients/black_pepper.webp',
  honey: '/assets/product-details/ingredients/honey.webp',
  paprika: '/assets/product-details/ingredients/paprika.webp',
  oregano: '/assets/product-details/ingredients/dried_oregano.webp',
};

const bottleFiles: Readonly<Record<string, string>> = { ketchup: 'regular-ketchup', mustard: 'yellow-mustard', mayonnaise: 'real-mayonnaise' };
export const bottleUrl = (id: string) => `/assets/products-redesign/bottles/${bottleFiles[id] ?? id}.webp`;
