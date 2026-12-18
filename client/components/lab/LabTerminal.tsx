import React, { useEffect, useRef, useState } from 'react';

interface LabTerminalProps {
  lines: string[];
  winPulseKey: number;
  quickCommands?: string[];
  onRunCommand: (cmd: string) => void;
  focusInputRef?: React.RefObject<HTMLInputElement | null>;
}

export const LabTerminal: React.FC<LabTerminalProps> = ({
  lines,
  winPulseKey,
  quickCommands = [],
  onRunCommand,
  focusInputRef,
}) => {
  const internalInputRef = useRef<HTMLInputElement>(null);
  const inputRef = focusInputRef || internalInputRef;
  const outRef = useRef<HTMLPreElement>(null);

  const [commandInput, setCommandInput] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  useEffect(() => {
    if (outRef.current) {
      outRef.current.scrollTop = outRef.current.scrollHeight;
    }
  }, [lines]);

  const submitCmd = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    setCmdHistory((prev) => [trimmed, ...prev.slice(0, 29)]);
    setHistoryIndex(-1);
    onRunCommand(trimmed);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commandInput.trim()) return;
    submitCmd(commandInput);
    setCommandInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      if (cmdHistory.length === 0) return;
      e.preventDefault();
      const nextIdx = Math.min(cmdHistory.length - 1, historyIndex + 1);
      setHistoryIndex(nextIdx);
      setCommandInput(cmdHistory[nextIdx] || '');
    } else if (e.key === 'ArrowDown') {
      if (historyIndex <= 0) {
        setHistoryIndex(-1);
        setCommandInput('');
        return;
      }
      e.preventDefault();
      const nextIdx = historyIndex - 1;
      setHistoryIndex(nextIdx);
      setCommandInput(cmdHistory[nextIdx] || '');
    }
  };

  return (
    <div
      key={winPulseKey > 0 ? `win-${winPulseKey}` : 'term'}
      className={`sx-lab-term ${winPulseKey > 0 ? 'sx-lab-term--win' : ''}`}
    >
      <div className="sx-lab-term-bar flex-wrap">
        <div className="d-flex align-items-center gap-2">
          <span className="sx-lab-dot sx-lab-dot--r" />
          <span className="sx-lab-dot sx-lab-dot--y" />
          <span className="sx-lab-dot sx-lab-dot--g" />
          <span className="sx-lab-term-title">aluno@kali: ~</span>
        </div>
        <div className="d-flex align-items-center gap-1 flex-wrap">
          <button type="button" className="sx-lab-term-util" onClick={() => submitCmd('ajuda')}>
            ajuda
          </button>
          <button type="button" className="sx-lab-term-util" onClick={() => submitCmd('dica')}>
            dica
          </button>
          <button type="button" className="sx-lab-term-util" onClick={() => onRunCommand('clear')}>
            limpar
          </button>
        </div>
      </div>

      {quickCommands.length > 0 && (
        <div
          className="px-3 py-2 d-flex align-items-center gap-1 flex-wrap border-bottom"
          style={{ backgroundColor: '#090d14', borderColor: '#1b222d' }}
        >
          <span className="small me-1" style={{ color: '#64748b', fontSize: 11 }}>
            Atalhos:
          </span>
          {quickCommands.map((qc) => (
            <button
              key={qc}
              type="button"
              className="sx-lab-term-util"
              onClick={() => {
                submitCmd(qc);
                inputRef.current?.focus();
              }}
            >
              {qc}
            </button>
          ))}
        </div>
      )}

      <pre
        ref={outRef}
        className="sx-lab-term-out"
        aria-live="polite"
        onClick={() => inputRef.current?.focus()}
      >
        {lines.length === 0
          ? 'Terminal Kali pronto. Escreva "ajuda" para listar comandos ou toque nos atalhos acima.'
          : lines.join('\n')}
      </pre>

      <form onSubmit={handleSubmit} className="sx-lab-term-line">
        <span className="sx-lab-prompt">aluno@kali:~$</span>
        <input
          ref={inputRef}
          type="text"
          value={commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Digite um comando ou resposta..."
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Comando do terminal"
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm flex-shrink-0 px-2 py-1"
          style={{ fontSize: 12 }}
          aria-label="Executar comando"
        >
          <i className="fa fa-play" />
        </button>
      </form>
    </div>
  );
};
