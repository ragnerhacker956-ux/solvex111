import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';

const SITE_PAGES: Record<string, { title: string; body: string }> = {
  terms: {
    title: 'Código de Conduta e Ética',
    body: 'A comunidade Solvex Cybersecurity é estritamente voltada à pesquisa defensiva, testes de intrusão autorizados, desenvolvimento seguro e educação ética. É proibida a divulgação de exploits não mitigados contra sistemas sem autorização expressa ou o compartilhamento de material ilícito.',
  },
  privacy: {
    title: 'Política de Privacidade',
    body: 'Você controla a visibilidade de cada publicação técnica através das opções Público ou Apenas Conexões, mantendo controle total sobre seu perfil e mensagens diretas. Dados pessoais sensíveis ficam isolados e protegidos pelas regras de segurança do banco de dados.',
  },
  about: {
    title: 'Sobre a Solvex Cybersecurity',
    body: 'Plataforma colaborativa dedicada a hackers éticos, pentesters, analistas de AppSec, engenheiros reversos e programadores comprometidos com o lema Protect · Detect · Prevent.',
  },
};

export const SitePage: React.FC = () => {
  const { slug = 'about' } = useParams();
  const navigate = useNavigate();
  const page = SITE_PAGES[slug] || SITE_PAGES.about;

  return (
    <div className="container-xl py-5">
      <div className="sx-card mx-auto" style={{ maxWidth: 780 }}>
        <div className="sx-card-header">{page.title}</div>
        <div className="sx-card-body">
          <p className="mb-4" style={{ color: '#cbd5e1' }}>
            {page.body}
          </p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate(-1)}>
            Voltar
          </button>
        </div>
      </div>
    </div>
  );
};
