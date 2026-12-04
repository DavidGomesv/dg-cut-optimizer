import { useEffect, useRef, useState } from 'react';
import { encode } from 'uqr';

/** Acima disto, os quadradinhos ficam pequenos demais para a câmera. */
const MAX_QR = 1400;

function qrCode(link: string) {
  if (link.length > MAX_QR) return null;
  const { data, size } = encode(link, { ecc: 'L', border: 4 });
  const path = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : '')));
  return { path: path.join(''), size };
}

export function ShareDialog({ link, onClose }: { link: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const qr = qrCode(link);

  useEffect(() => dialog.current!.showModal(), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Sem permissão para copiar, o link fica selecionado para copiar à mão.
      field.current!.select();
    }
  };

  return (
    <dialog ref={dialog} className="share" aria-labelledby="share-title" onClose={onClose}>
      <h2 id="share-title">Abrir no celular</h2>
      {qr ? (
        <>
          <p>Aponte a câmera do celular para o código ou envie o link.</p>
          <svg
            viewBox={`0 0 ${qr.size} ${qr.size}`}
            shapeRendering="crispEdges"
            role="img"
            aria-label="QR code do plano"
          >
            <path d={qr.path} />
          </svg>
        </>
      ) : (
        <p>Este plano é grande demais para um QR code. Copie o link e envie para o celular.</p>
      )}
      <input ref={field} readOnly value={link} aria-label="Link do plano" />
      <div className="share-foot">
        <button type="button" className="add" onClick={() => dialog.current!.close()}>
          Fechar
        </button>
        <button type="button" className="primary" onClick={copy}>
          {copied ? 'Link copiado' : 'Copiar link'}
        </button>
      </div>
    </dialog>
  );
}
