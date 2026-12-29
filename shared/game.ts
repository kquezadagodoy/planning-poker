export const decks: Record<string, string[]> = {
  "Fibonacci modificada": [
    "0",
    "½",
    "1",
    "2",
    "3",
    "5",
    "8",
    "13",
    "20",
    "40",
    "100",
  ],
  Fibonacci: ["0", "1", "2", "3", "5", "8", "13", "21", "34", "55", "89"],
  "T-Shirt Sizes": ["XS", "S", "M", "L", "XL", "XXL"],
  "Potencias de 2": ["1", "2", "4", "8", "16", "32", "64"],
  Secuencial: Array.from({ length: 10 }, (_, i) => String(i + 1)),
  Personalizado: [],
};
export const special = {
  "?": "Información insuficiente",
  "☕": "Necesito un descanso",
  "∞": "Tarea demasiado grande",
};
export const actions = [
  "Bola de papel",
  "Bomba",
  "Tomate",
  "Balde de agua",
  "Confeti",
  "Café",
  "Cohete",
  "Gallina",
  "Corazón",
  "Despertador",
];
export type Deck = { scale: string; cards: string[]; extras: string[] };
export type Player = {
  host?: boolean;
  id: string;
  name: string;
  spectator: boolean;
  connected: boolean;
  voted: boolean;
  vote?: string;
};
export type State = {
  id: string;
  name: string;
  owner: string;
  me: string;
  players: Player[];
  deck: Deck;
  round: string;
  revealed: boolean;
  interactions: boolean;
  consensus?: string;
  winner?: string;
  spinning: boolean;
};
export type Effect = {
  id: string;
  round: string;
  kind: string;
  from: string;
  target: string;
  index: number;
};
export type Reply = {
  error?: string;
  token?: string;
  id?: string;
  name?: string;
};

export function makeDeck(
  scale: string,
  custom: string,
  extras: string[],
): Deck {
  if (
    !Object.hasOwn(decks, scale) ||
    !Array.isArray(extras) ||
    extras.length > 3 ||
    extras.some((x) => typeof x !== "string" || !Object.hasOwn(special, x))
  )
    throw Error("Mazo inválido.");
  const cards =
    scale === "Personalizado"
      ? custom.split(",").map((x) => x.trim())
      : decks[scale];
  if (
    cards.length < 2 ||
    cards.length > 30 ||
    cards.some((x) => !x || x.length > 8 || Object.hasOwn(special, x)) ||
    new Set(cards).size !== cards.length
  )
    throw Error(
      "Usa de 2 a 30 cartas únicas de hasta 8 caracteres. Reserva ?, ☕ e ∞ para las especiales.",
    );
  return { scale, cards, extras: [...new Set(extras)] };
}
export function consensus(players: Player[], deck: Deck) {
  const active = players.filter((p) => p.connected && !p.spectator);
  const first = active[0]?.vote;
  if (
    active.length >= 2 &&
    first &&
    deck.cards.includes(first) &&
    active.every((p) => p.vote === first)
  )
    return first;
}
export function stats(players: Player[], deck: Deck) {
  const votes = players.flatMap((p) => (p.vote ? [p.vote] : []));
  const ordinary = votes.filter((x) => deck.cards.includes(x));
  const counts = (cards: string[]) =>
    cards
      .map((card) => ({ card, count: votes.filter((x) => x === card).length }))
      .filter((x) => x.count);
  const distribution = counts(deck.cards);
  const max = Math.max(0, ...distribution.map((x) => x.count));
  const numeric = (x: string) =>
    x === "½" ? 0.5 : /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(x) ? Number(x) : NaN;
  const numbers = ordinary.map(numeric).sort((a, b) => a - b);
  const n = numbers.length;
  return {
    distribution,
    specials: counts(deck.extras),
    mode: distribution.filter((x) => x.count === max).map((x) => x.card),
    match: n ? Math.round((100 * max) / n) : 0,
    summary:
      n && deck.cards.every((x) => Number.isFinite(numeric(x)))
        ? {
            Promedio: numbers.reduce((a, b) => a + b, 0) / n,
            Mediana:
              (numbers[Math.floor((n - 1) / 2)] + numbers[Math.floor(n / 2)]) /
              2,
            Mínimo: numbers[0],
            Máximo: numbers[n - 1],
          }
        : undefined,
  };
}
