import React, { useState } from 'react';
import { submitReport } from '../lib/solvexApi';
import { formatReadableError } from '../lib/validation';
import type { ReportTargetType } from '../types/solvex';

const REPORT_REASONS = [
  'Spam ou autopromoção excessiva',
  'Conteúdo ofensivo, assédio ou ataque pessoal',
  'Vazamento de dados sensíveis / Doxxing',
  'Exploit malicioso sem contexto ético / Malware',
  'Discurso de ódio ou violação do Código de Ética',
  'Outro motivo',
];

interface ReportModalProps {
  targetType: ReportTargetType;
  targetId: string;
  targetUid?: string;
  targetLabel: string;
  onClose: () => void;
  onSubmitted?: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  targetType,
  targetId,
  targetUid,
  targetLabel,
  onClose,
  onSubmitted,
}) => {
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await submitReport({
        targetType,
        targetId,
        targetUid,
        reason,
        details,
      });
      setDone(true);
      onSubmitted?.();
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="sx-reel-sheet-backdrop align-items-center p-2 p-sm-4"
      role="dialog"
      aria-modal="true"
      aria-label="Enviar Denúncia"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="sx-card w-100 overflow-hidden"
        style={{ maxWidth: 480 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sx-card-header d-flex align-items-center justify-content-between">
          <span className="text-danger">
            <i className="fa fa-flag me-2" />
            Denunciar à Moderação
          </span>
          <button
            type="button"
            className="sx-icon-btn"
            aria-label="Fechar"
            disabled={submitting}
            onClick={onClose}
          >
            <i className="fa fa-xmark" />
          </button>
        </div>

        <div className="sx-card-body">
          {done ? (
            <div className="text-center py-3">
              <div
                className="mx-auto mb-3 d-flex align-items-center justify-content-center rounded-circle"
                style={{
                  width: 52,
                  height: 52,
                  backgroundColor: 'rgba(34,197,94,0.14)',
                  border: '1px solid rgba(34,197,94,0.35)',
                  color: '#4ade80',
                  fontSize: 20,
                }}
              >
                <i className="fa fa-check" />
              </div>
              <h3 className="h6 text-light mb-2">Denúncia Recebida</h3>
              <p className="small text-secondary mb-3">
                Sua denúncia sobre <strong>{targetLabel}</strong> foi enviada ao painel administrativo
                da Solvex para análise.
              </p>
              <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
                Fechar
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <div
                className="p-2 px-3 rounded-3 mb-3 small text-secondary"
                style={{
                  backgroundColor: '#0d1118',
                  border: '1px solid rgba(226,232,240,0.08)',
                }}
              >
                Alvo: <strong className="text-light">{targetLabel}</strong>
              </div>

              {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}

              <div className="mb-3">
                <label className="form-label small text-secondary">Motivo da denúncia</label>
                <select
                  className="form-select"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                >
                  {REPORT_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mb-3">
                <label className="form-label small text-secondary">
                  Detalhes adicionais (opcional)
                </label>
                <textarea
                  className="form-control"
                  rows={3}
                  maxLength={600}
                  placeholder="Explique o ocorrido para ajudar a moderação..."
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                />
              </div>

              <div className="d-flex justify-content-end gap-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={submitting}
                  onClick={onClose}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-danger btn-sm" disabled={submitting}>
                  {submitting ? 'Enviando...' : 'Enviar Denúncia'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
