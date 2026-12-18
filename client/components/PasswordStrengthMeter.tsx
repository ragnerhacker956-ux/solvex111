import React, { useMemo } from 'react';

export interface PasswordAssessment {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  tone: 'empty' | 'weak' | 'fair' | 'good' | 'strong';
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
    notCommon: boolean;
  };
  isAcceptable: boolean;
}

const COMMON_WEAK_PASSWORDS = new Set([
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password123',
  'senha123',
  'senha1234',
  'qwerty',
  'qwerty123',
  'admin123',
  'solvex',
  'solvex123',
  'letmein',
  'welcome',
  'abc123',
  '000000',
  '111111',
  'iloveyou',
]);

export function evaluatePasswordStrength(password: string): PasswordAssessment {
  const value = password || '';
  const lower = value.trim().toLowerCase();

  const checks = {
    minLength: value.length >= 8,
    hasUpper: /[A-Z]/.test(value),
    hasLower: /[a-z]/.test(value),
    hasNumber: /\d/.test(value),
    hasSymbol: /[^A-Za-z0-9\s]/.test(value),
    notCommon: lower.length === 0 ? true : !COMMON_WEAK_PASSWORDS.has(lower),
  };

  if (!value) {
    return {
      score: 0,
      label: 'Digite uma senha',
      tone: 'empty',
      checks,
      isAcceptable: false,
    };
  }

  let points = 0;
  if (value.length >= 6) points += 1;
  if (checks.minLength) points += 1;
  if (value.length >= 12) points += 1;
  if (checks.hasUpper && checks.hasLower) points += 1;
  if (checks.hasNumber) points += 1;
  if (checks.hasSymbol) points += 1;

  if (!checks.notCommon) {
    return {
      score: 1,
      label: 'Muito comum (insegura)',
      tone: 'weak',
      checks,
      isAcceptable: false,
    };
  }

  let score: 1 | 2 | 3 | 4 = 1;
  let label = 'Fraca';
  let tone: 'weak' | 'fair' | 'good' | 'strong' = 'weak';

  if (points >= 6) {
    score = 4;
    label = 'Forte';
    tone = 'strong';
  } else if (points >= 4) {
    score = 3;
    label = 'Boa';
    tone = 'good';
  } else if (points >= 3) {
    score = 2;
    label = 'Razoável';
    tone = 'fair';
  }

  return {
    score,
    label,
    tone,
    checks,
    isAcceptable: value.length >= 8 && checks.notCommon,
  };
}

interface PasswordStrengthMeterProps {
  password: string;
  id?: string;
}

export const PasswordStrengthMeter: React.FC<PasswordStrengthMeterProps> = ({ password, id }) => {
  const assessment = useMemo(() => evaluatePasswordStrength(password), [password]);

  if (!password) return null;

  const requirements = [
    { key: 'len', ok: assessment.checks.minLength, text: '8+ caracteres' },
    {
      key: 'case',
      ok: assessment.checks.hasUpper && assessment.checks.hasLower,
      text: 'Maiúsc. e minúsc.',
    },
    { key: 'num', ok: assessment.checks.hasNumber, text: 'Número' },
    { key: 'sym', ok: assessment.checks.hasSymbol, text: 'Símbolo (!@#)' },
  ];

  return (
    <div id={id} className="sx-pw-meter mt-2" aria-live="polite">
      <div className="sx-pw-meter-head">
        <span className="sx-pw-meter-caption">Força da senha</span>
        <span className={`sx-pw-meter-label sx-pw-${assessment.tone}`}>{assessment.label}</span>
      </div>

      <div className="sx-pw-bars" role="presentation">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={`sx-pw-bar ${assessment.score >= step ? `active sx-pw-bg-${assessment.tone}` : ''}`}
          />
        ))}
      </div>

      {!assessment.checks.notCommon && (
        <div className="sx-pw-warning">
          <i className="fa fa-triangle-exclamation me-1" aria-hidden="true" />
          Evite senhas conhecidas ou sequências simples.
        </div>
      )}

      <div className="sx-pw-reqs">
        {requirements.map((item) => (
          <span key={item.key} className={`sx-pw-req ${item.ok ? 'met' : ''}`}>
            <i
              className={`fa ${item.ok ? 'fa-check' : 'fa-circle-dot'} me-1`}
              aria-hidden="true"
            />
            {item.text}
          </span>
        ))}
      </div>
    </div>
  );
};
