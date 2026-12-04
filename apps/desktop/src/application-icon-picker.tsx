import { AppButton } from "./app-button";
import { useEffect, useRef, useState } from "react";
import { ProfileIcon } from "./profile-icon";
import { appIds } from "./profiles";
import { findApplicationIcons, type ApplicationIcon, type FindApplicationIcons } from "./application-icons";

export function ApplicationIconPicker({ apps, automaticAppId, hasIcon, needsName = false, onSelect, onName, onPending, find = findApplicationIcons }: {
  apps: string; automaticAppId: string | null; hasIcon: boolean; needsName?: boolean; onSelect: (icon: string) => void; onName?: (name: string) => void;
  onPending: (pending: boolean) => void; find?: FindApplicationIcons;
}) {
  const [choices, setChoices] = useState<ApplicationIcon[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const request = useRef(0);
  const callbacks = useRef({ onSelect, onName, onPending, find });
  callbacks.current = { onSelect, onName, onPending, find };
  // Invalidate responses when associations change or this editor is closed.
  useEffect(() => {
    setChoices([]); setMessage("");
    return () => { request.current++; callbacks.current.onPending(false); };
  }, [apps]);
  async function search(ids: string[], automatic?: { icon: boolean; name: boolean }) {
    const version = ++request.current;
    setChoices([]); setMessage(""); setLoading(true); callbacks.current.onPending(true);
    try {
      const result = await callbacks.current.find(ids);
      if (request.current !== version) return;
      if (automatic && result.length === 1) {
        const [found] = result, name = automatic.name && found.name_known ? found.name : null;
        if (automatic.icon) callbacks.current.onSelect(found.icon);
        if (name) callbacks.current.onName?.(name);
        if (automatic.icon) setMessage(`Ícone${name ? " e nome" : ""} de ${found.name} ${name ? "preenchidos" : "selecionado"}. Salve o perfil para aplicar.`);
        else if (name) setMessage(`Nome preenchido com ${name}.`);
      } else if (!result.length) {
        if (automatic && !automatic.icon) return;
        setMessage("Não encontramos um ícone local para esses aplicativos. Você pode escolher uma imagem.");
      } else if (result.length === 1) {
        callbacks.current.onSelect(result[0].icon);
        setMessage(`Ícone de ${result[0].name} selecionado. Salve o perfil para aplicar.`);
      } else if (!automatic) {
        setChoices(result); setMessage("Escolha o aplicativo que vai representar este perfil.");
      }
    } catch {
      if (request.current === version) setMessage("Não foi possível buscar os ícones locais. Tente novamente ou escolha uma imagem.");
    } finally {
      if (request.current === version) { setLoading(false); callbacks.current.onPending(false); }
    }
  }
  useEffect(() => {
    // Capture fills an empty icon or name only; anything already chosen or typed stays intact.
    if (automaticAppId && (!hasIcon || needsName)) void search([automaticAppId], { icon: !hasIcon, name: needsName });
    // Only a new capture should trigger automatic lookup.
  }, [automaticAppId]);
  return <div className="application-icon-picker">
    <AppButton type="button" className="secondary-button" disabled={loading || !appIds(apps).length} onClick={() => void search(appIds(apps))}>
      {loading ? "Buscando ícones…" : "Usar ícone do aplicativo"}
    </AppButton>
    {!appIds(apps).length && <p className="hint">Associe um aplicativo ao perfil para buscar seu ícone.</p>}
    {message && <p className="hint" role="status">{message}</p>}
    {choices.length > 0 && <div className="application-icon-choices" role="group" aria-label="Ícones dos aplicativos associados">
      {choices.map(choice => <AppButton type="button" className="application-icon-choice secondary-button" key={choice.app_id}
        onClick={() => { onSelect(choice.icon); setChoices([]); setMessage(`Ícone de ${choice.name} selecionado. Salve o perfil para aplicar.`); }}>
        <ProfileIcon icon={choice.icon} /><span>{choice.name}<small>{choice.app_id}</small></span>
      </AppButton>)}
    </div>}
  </div>;
}
