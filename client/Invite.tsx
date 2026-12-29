import { useEffect, useState } from "react";
import { Copy, Share2 } from "lucide-react";
import type { Session } from "./direct";

export function CopyField({ value, title }: { value: string; title: string }) {
  const [copied, mark] = useState(false);
  useEffect(() => {
    mark(false);
  }, [value]);
  return (
    <div className="link-field">
      <input
        aria-label={title}
        readOnly
        value={value}
        onFocus={(e) => e.target.select()}
      />
      <button
        type="button"
        disabled={!value}
        onClick={async (e) => {
          const field = e.currentTarget
            .previousElementSibling as HTMLInputElement;
          try {
            await navigator.clipboard.writeText(value);
            mark(true);
          } catch {
            field.focus();
            field.select();
          }
        }}
      >
        <Copy />
        {copied ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}

export function Invite({ session }: { session: Session }) {
  const [link, setLink] = useState("");
  const [error, fail] = useState("");
  useEffect(() => {
    session.invite().then(setLink, (e) => fail(e.message));
  }, [session]);
  return (
    <>
      <div className="invite-step">
        <p>
          {session.localOnly
            ? "Modo local. Este enlace solo funciona entre pestañas del mismo perfil de navegador. El sitio estático necesita habilitar /_poker para conectar otros equipos."
            : "Envía este mismo enlace a todo el equipo. Quien lo abra entra directamente mientras la sala esté activa."}
        </p>
        <CopyField value={link} title="Enlace de la sala" />
        {link && typeof navigator.share === "function" && (
          <button
            onClick={() => navigator.share({ url: link }).catch(() => {})}
          >
            <Share2 />
            Compartir
          </button>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      <small>
        Si cierras o recargas esta pestaña, termina la sala para todos.
      </small>
    </>
  );
}
