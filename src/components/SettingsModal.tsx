import { useState, useEffect } from 'react';
import { X, Key, Cpu, Check, Copy, Trash2, AlertTriangle } from 'lucide-react';
import {
  AVAILABLE_MODELS,
  DEFAULT_FAL_MODEL,
  clearReferenceCache,
  getApiKey,
  getSelectedModel,
  setApiKey,
  setSelectedModel,
} from '../lib/falService';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigSaved: () => void;
}

export function SettingsModal({ isOpen, onClose, onConfigSaved }: SettingsModalProps) {
  const [keyInput, setKeyInput] = useState('');
  const [modelInput, setModelInput] = useState(DEFAULT_FAL_MODEL);
  const [copiedLink, setCopiedLink] = useState(false);
  const [clearedCache, setClearedCache] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setKeyInput(getApiKey());
      setModelInput(getSelectedModel());
      setCopiedLink(false);
      setClearedCache(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setApiKey(keyInput);
    setSelectedModel(modelInput);
    onConfigSaved();
    onClose();
  };

  const handleCopyMagicLink = async () => {
    const trimmed = keyInput.trim();
    if (!trimmed) return;
    const baseUrl = window.location.origin + window.location.pathname;
    const magicLink = `${baseUrl}#key=${encodeURIComponent(trimmed)}`;
    try {
      await navigator.clipboard.writeText(magicLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleClearRefCache = () => {
    clearReferenceCache();
    setClearedCache(true);
    setTimeout(() => setClearedCache(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-[#141414] border border-neutral-800 rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800/80">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-[#ff7800]" />
            <h2 className="font-mono text-sm uppercase tracking-widest text-neutral-100">
              Impostazioni Laboratorio
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi impostazioni"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-5">
          {!keyInput.trim() && (
            <div className="flex items-start gap-3 p-3 rounded-xl bg-[#ff7800]/10 border border-[#ff7800]/30 text-xs text-[#ffb066]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#ff7800]" />
              <p>
                Inserisci la tua chiave API Fal.ai (<code className="font-mono">FAL_KEY</code>) per
                sviluppare le foto in Camera Oscura. La chiave rimane salvata solo nel tuo browser.
              </p>
            </div>
          )}

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-neutral-400">
              <Key className="w-3.5 h-3.5 text-[#ff7800]" />
              Chiave API Fal.ai (FAL_KEY)
            </label>
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="key_id:key_secret"
              autoComplete="off"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0d0d0d] border border-neutral-800 focus:border-[#ff7800] focus:outline-none font-mono text-sm text-neutral-100 placeholder:text-neutral-600"
            />
            {keyInput.trim() && (
              <button
                type="button"
                onClick={handleCopyMagicLink}
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[#ff7800] hover:text-[#ff9433] transition-colors pt-1"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Magic Link copiato!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copia Magic Link (#key=...) per gli amici
                  </>
                )}
              </button>
            )}
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-neutral-400">
              <Cpu className="w-3.5 h-3.5 text-[#ff7800]" />
              Modello Fal.ai
            </label>
            <select
              value={
                AVAILABLE_MODELS.some((m) => m.id === modelInput)
                  ? modelInput
                  : 'custom'
              }
              onChange={(e) => {
                if (e.target.value !== 'custom') {
                  setModelInput(e.target.value);
                }
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0d0d0d] border border-neutral-800 focus:border-[#ff7800] focus:outline-none text-sm text-neutral-100"
            >
              {AVAILABLE_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
              {!AVAILABLE_MODELS.some((m) => m.id === modelInput) && (
                <option value="custom">Personalizzato</option>
              )}
            </select>
            <input
              type="text"
              value={modelInput}
              onChange={(e) => setModelInput(e.target.value)}
              placeholder={DEFAULT_FAL_MODEL}
              className="w-full px-3.5 py-2 rounded-xl bg-[#0d0d0d] border border-neutral-800/80 focus:border-[#ff7800] focus:outline-none font-mono text-xs text-neutral-300"
            />
          </div>

          <div className="pt-1 flex items-center justify-between border-t border-neutral-800/70">
            <button
              type="button"
              onClick={handleClearRefCache}
              className="inline-flex items-center gap-1.5 text-xs font-mono text-neutral-400 hover:text-neutral-200 transition-colors py-2"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {clearedCache ? 'Cache riferimenti svuotata' : 'Svuota cache ref1-3'}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-mono uppercase tracking-wider text-neutral-400 hover:text-white transition-colors"
              >
                Annulla
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#ff7800] hover:bg-[#ff8c24] text-black font-mono font-bold text-xs uppercase tracking-wider transition-colors"
              >
                Salva
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
