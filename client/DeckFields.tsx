import { useState } from "react";
import { ChevronDown, Layers, Settings2, Plus, Minus } from "lucide-react";
import { decks, special, makeDeck, type Deck } from "../shared/game.ts";
export const initial = makeDeck("Fibonacci", "", Object.keys(special));

export function DeckFields({ deck = initial }: { deck?: Deck }) {
  const [scale, setScale] = useState(deck.scale);
  const [more, setMore] = useState(false);
  return (
    <>
      <label>
        Sistema de puntuación
        <span className="input">
          <Layers />
          <select
            name="scale"
            value={scale}
            onChange={(e) => setScale(e.target.value)}
          >
            {Object.keys(decks).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <ChevronDown />
        </span>
      </label>
      {scale === "Personalizado" && (
        <label>
          Cartas separadas por comas
          <input
            name="custom"
            required
            placeholder="XS, S, M, L"
            defaultValue={deck.scale === scale ? deck.cards.join(", ") : ""}
          />
        </label>
      )}
      <button
        type="button"
        className="more"
        aria-expanded={more}
        onClick={() => setMore(!more)}
      >
        <Settings2 />
        Cartas especiales{more ? <Minus /> : <Plus />}
      </button>
      <div hidden={!more}>
        {Object.entries(special).map(([card, label]) => (
          <label className="check" key={card}>
            <input
              type="checkbox"
              name="extra"
              value={card}
              defaultChecked={deck.extras.includes(card)}
            />
            {card} · {label}
          </label>
        ))}
      </div>
    </>
  );
}
export function readForm(form: FormData) {
  return makeDeck(
    String(form.get("scale")),
    String(form.get("custom") || ""),
    form.getAll("extra").map(String),
  );
}
