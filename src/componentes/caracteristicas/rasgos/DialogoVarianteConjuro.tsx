import { useState } from "react";
import { DialogoModal } from "@/componentes/comunes/DialogoModal";
import { confirmarOpcionDialogo } from "./elegirVarianteConjuro";
import { Bookmark, Check, Info, Sparkles, X } from "lucide-react";
import estilos from "./DialogoRasgo.module.css";

export interface OpcionesDialogoLanzamiento {
  nombre: string;
  etiqueta: string;
  descripcion: string;
  opciones: { id: string; texto: string; detalle?: string; deshabilitado?: boolean }[];
  recordar?: {
    permitido: (idOpcion: string) => boolean;
    alRecordar: (idOpcion: string) => void;
    aviso?: string;
  };
}

export function DialogoVariante({ nombre, etiqueta, descripcion, opciones, recordar, resolver }: OpcionesDialogoLanzamiento & { resolver: (valor?: string) => void }) {
  const [marcado, setMarcado] = useState(false);

  const seleccionar = (idOpcion: string) => {
    confirmarOpcionDialogo(idOpcion, marcado, recordar, resolver);
  };

  return <DialogoModal className={estilos.dialogo} etiqueta={etiqueta} alCerrar={() => resolver()}>
    <header className={estilos.cabecera}><Sparkles size={18} aria-hidden="true" /><h3>{nombre}</h3>
      <button type="button" className={estilos.cerrar} aria-label="Cerrar opciones de lanzamiento" onClick={() => resolver()}><X size={18} /></button></header>
    <div className={`u-scroll-cef ${estilos.cuerpo}`}><p className={estilos.introduccion}>{descripcion}</p>
      <div className={estilos.opcionesLanzamiento}>{opciones.map(o => <button type="button" key={o.id} disabled={o.deshabilitado}
        aria-label={o.texto} onClick={() => seleccionar(o.id)}><strong>{o.texto}</strong>{o.detalle && <span>{o.detalle}</span>}</button>)}</div>
      {recordar && (
        <div className={estilos.bloqueRecordar}>
          <label className={`${estilos.tarjetaRecordar} ${marcado ? estilos.tarjetaRecordarActiva : ""}`}>
            <input
              type="checkbox"
              className={estilos.checkboxOculto}
              checked={marcado}
              onChange={e => setMarcado(e.target.checked)}
            />
            <span className={estilos.indicadorCheck} aria-hidden="true">
              {marcado && <Check size={12} strokeWidth={3} />}
            </span>
            <span className={estilos.iconoRecordar} aria-hidden="true">
              <Bookmark size={14} />
            </span>
            <span className={estilos.contenidoRecordar}>
              <span className={estilos.cabeceraRecordar}>
                <span className={estilos.tituloRecordar}>Recordar mi elección para este rasgo</span>
                {marcado && <span className={estilos.badgeRecordarActivo}>Fijado</span>}
              </span>
              {recordar.aviso ? (
                <span className={estilos.avisoRecordar}>
                  <Info size={12} aria-hidden="true" />
                  <span>{recordar.aviso}</span>
                </span>
              ) : (
                <span className={estilos.subtituloRecordar}>
                  Se aplicará automáticamente en próximas tiradas.
                </span>
              )}
            </span>
          </label>
        </div>
      )}
    </div>
    <footer className={estilos.acciones}>
      <button type="button" onClick={() => resolver()}>Cancelar</button>
    </footer>
  </DialogoModal>;
}

