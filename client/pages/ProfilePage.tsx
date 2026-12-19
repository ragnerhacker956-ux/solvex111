import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { RankBadge, RankProgressCard, UserAvatar } from '../components/UserIdentity';
import { ReportModal } from '../components/ReportModal';
import { WallComposer } from '../components/WallComposer';
import { WallPostCard } from '../components/WallPostCard';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  acceptFriendRequest,
  deleteOwnAccount,
  exportOwnAccountData,
  fetchFriendRequests,
  fetchFriendsUids,
  fetchUserByUsername,
  fetchUserXpEvents,
  fetchUsersMap,
  listProfilePosts,
  removeConnection,
  sendFriendRequest,
  updateProfileImage,
  updateProfileInfo,
  uploadImageFile,
} from '../lib/solvexApi';
import { formatReadableError, friendlyTime, LIMITS } from '../lib/validation';
import type { EnrichedPost, Gender, UserProfile, XpEvent } from '../types/solvex';

const BROWSER_NOTIF_KEY = 'solvex:browser_notifs_v1';

interface MfaFactorItem {
  id: string;
  friendlyName: string;
  status: string;
}

export const ProfilePage: React.FC = () => {
  const { username = '', subpage = 'timeline' } = useParams();
  const navigate = useNavigate();
  const {
    profile: viewer,
    privateInfo,
    refreshProfile,
    refreshSidebarData,
    updateOwnPassword,
    logout,
  } = useAuth();

  const [profileUser, setProfileUser] = useState<UserProfile | null>(null);
  const [posts, setPosts] = useState<EnrichedPost[]>([]);
  const [profileFriends, setProfileFriends] = useState<UserProfile[]>([]);
  const [xpEvents, setXpEvents] = useState<XpEvent[]>([]);
  const [isFriend, setIsFriend] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const [requestReceived, setRequestReceived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);

  // Edit state
  const [editFirst, setEditFirst] = useState('');
  const [editLast, setEditLast] = useState('');
  const [editSpecialty, setEditSpecialty] = useState('');
  const [editGender, setEditGender] = useState<Gender>('other');
  const [editBirthdate, setEditBirthdate] = useState('');
  const [editBio, setEditBio] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [busyConnection, setBusyConnection] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  // Account & Security state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [securityBanner, setSecurityBanner] = useState<string | null>(null);
  const [securityError, setSecurityError] = useState<string | null>(null);

  const [mfaFactors, setMfaFactors] = useState<MfaFactorItem[]>([]);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaEnrollData, setMfaEnrollData] = useState<{
    factorId: string;
    qrSrc: string;
    secret: string;
  } | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState('');
  const [confirmDisableMfaId, setConfirmDisableMfaId] = useState<string | null>(null);

  const [browserNotifsEnabled, setBrowserNotifsEnabled] = useState<boolean>(() => {
    try {
      return (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        localStorage.getItem(BROWSER_NOTIF_KEY) === '1'
      );
    } catch {
      return false;
    }
  });
  const [exportBusy, setExportBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmUsername, setDeleteConfirmUsername] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  const loadProfile = useCallback(async (silent = false) => {
    if (!viewer) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const target = await fetchUserByUsername(username);
      if (!target) {
        setProfileUser(null);
        if (!silent) setLoading(false);
        return;
      }
      setProfileUser(target);

      const [viewerFriendUids, targetFriendUids, reqData] = await Promise.all([
        fetchFriendsUids(viewer.uid),
        fetchFriendsUids(target.uid),
        fetchFriendRequests(),
      ]);

      const friendFlag = viewerFriendUids.includes(target.uid);
      setIsFriend(friendFlag);
      setRequestSent(reqData.outgoing.some((r) => r.toUid === target.uid));
      setRequestReceived(reqData.incoming.some((r) => r.fromUid === target.uid));

      const [enriched, friendsMap, xpHistory] = await Promise.all([
        listProfilePosts(target.uid),
        fetchUsersMap(targetFriendUids),
        target.uid === viewer.uid ? fetchUserXpEvents(target.uid) : Promise.resolve([]),
      ]);

      setPosts(enriched);
      setProfileFriends(Array.from(friendsMap.values()));
      setXpEvents(xpHistory);

      if (target.uid === viewer.uid) {
        setEditFirst(target.firstName);
        setEditLast(target.lastName);
        setEditSpecialty(target.specialty);
        setEditGender(target.gender);
        setEditBio(target.bio);
      }
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [username, viewer]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (viewer && profileUser?.uid === viewer.uid) {
      setEditBirthdate(privateInfo?.birthdate || '');
    }
  }, [viewer, profileUser?.uid, privateInfo?.birthdate]);

  const loadMfaFactors = useCallback(async () => {
    try {
      const { data, error: mfaErr } = await supabase.auth.mfa.listFactors();
      if (mfaErr || !data) return;
      const totpList = (data.totp || []).map((f) => ({
        id: f.id,
        friendlyName: f.friendly_name || 'Autenticador TOTP',
        status: f.status,
      }));
      setMfaFactors(totpList.filter((f) => f.status === 'verified'));
    } catch {
      // ignore MFA list fallback
    }
  }, []);

  useEffect(() => {
    if (viewer && profileUser?.uid === viewer.uid && subpage === 'edit') {
      void loadMfaFactors();
    }
  }, [viewer, profileUser?.uid, subpage, loadMfaFactors]);

  if (!viewer) return null;

  if (loading) {
    return (
      <div className="container-xl py-5 text-center text-secondary">Carregando perfil...</div>
    );
  }

  if (!profileUser) {
    return (
      <div className="container-xl py-5">
        <div className="sx-card mx-auto text-center" style={{ maxWidth: 520 }}>
          <div className="sx-card-body py-5">
            <h1 className="h2 text-danger mb-2">404</h1>
            <h2 className="h5 mb-2">Perfil não encontrado</h2>
            <p className="text-secondary small mb-4">
              O perfil solicitado não foi localizado na rede.
            </p>
            <Link to="/home" className="btn btn-primary btn-sm">
              Voltar ao Feed Técnico
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isOwn = viewer.uid === profileUser.uid;
  const photos = posts.filter((item) => Boolean(item.post.imageUrl));

  const handleUploadImage = async (field: 'avatarUrl' | 'coverUrl', file?: File) => {
    if (!file || !isOwn) return;
    setError(null);
    try {
      const url = await uploadImageFile(file);
      await updateProfileImage(field, url);
      await Promise.all([refreshProfile(), loadProfile()]);
    } catch (err) {
      setError(formatReadableError(err));
    }
  };

  const runConnectionAction = async (fn: () => Promise<void>, refreshSidebar = true) => {
    if (busyConnection) return;
    setBusyConnection(true);
    setError(null);
    try {
      await fn();
      await (refreshSidebar
        ? Promise.all([loadProfile(), refreshSidebarData()])
        : loadProfile());
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setBusyConnection(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwn) return;
    setSavingEdit(true);
    setError(null);
    setSavedBanner(false);
    try {
      await updateProfileInfo({
        firstName: editFirst,
        lastName: editLast,
        specialty: editSpecialty,
        gender: editGender,
        bio: editBio,
        birthdate: editBirthdate,
      });
      await Promise.all([refreshProfile(), loadProfile()]);
      setSavedBanner(true);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityError(null);
    setSecurityBanner(null);
    if (newPassword.length < 6) {
      setSecurityError('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setSecurityError('As senhas digitadas não conferem.');
      return;
    }
    setPasswordBusy(true);
    try {
      await updateOwnPassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setSecurityBanner('Senha alterada com sucesso.');
    } catch (err) {
      setSecurityError(formatReadableError(err));
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleStartMfaEnroll = async () => {
    setSecurityError(null);
    setSecurityBanner(null);
    setMfaBusy(true);
    try {
      const { data, error: enrollErr } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Solvex Authenticator',
      });
      if (enrollErr || !data?.totp) {
        throw new Error(enrollErr?.message || 'Não foi possível iniciar a configuração 2FA.');
      }
      const rawQr = data.totp.qr_code || '';
      const qrSrc = rawQr.startsWith('data:image/')
        ? rawQr
        : `data:image/svg+xml;utf8,${encodeURIComponent(rawQr)}`;
      setMfaEnrollData({
        factorId: data.id,
        qrSrc,
        secret: data.totp.secret,
      });
      setMfaVerifyCode('');
    } catch (err) {
      setSecurityError(formatReadableError(err));
    } finally {
      setMfaBusy(false);
    }
  };

  const handleVerifyMfaEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaEnrollData) return;
    const cleanCode = mfaVerifyCode.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      setSecurityError('Digite o código numérico de 6 dígitos gerado pelo aplicativo autenticador.');
      return;
    }
    setSecurityError(null);
    setSecurityBanner(null);
    setMfaBusy(true);
    try {
      const { error: verifyErr } = await supabase.auth.mfa.challengeAndVerify({
        factorId: mfaEnrollData.factorId,
        code: cleanCode,
      });
      if (verifyErr) throw new Error(verifyErr.message);
      setMfaEnrollData(null);
      setMfaVerifyCode('');
      await loadMfaFactors();
      setSecurityBanner('Autenticação em 2 fatores (2FA) ativada com sucesso!');
    } catch (err) {
      setSecurityError(formatReadableError(err));
    } finally {
      setMfaBusy(false);
    }
  };

  const handleDisableMfa = async (factorId: string) => {
    setSecurityError(null);
    setSecurityBanner(null);
    setMfaBusy(true);
    try {
      const { error: unenrollErr } = await supabase.auth.mfa.unenroll({ factorId });
      if (unenrollErr) throw new Error(unenrollErr.message);
      setConfirmDisableMfaId(null);
      await loadMfaFactors();
      setSecurityBanner('Autenticação em 2 fatores removida da sua conta.');
    } catch (err) {
      setSecurityError(formatReadableError(err));
    } finally {
      setMfaBusy(false);
    }
  };

  const handleToggleBrowserNotifs = async () => {
    setSecurityError(null);
    setSecurityBanner(null);
    if (typeof Notification === 'undefined') {
      setSecurityError('Este navegador não suporta notificações nativas.');
      return;
    }
    if (browserNotifsEnabled) {
      try {
        localStorage.setItem(BROWSER_NOTIF_KEY, '0');
      } catch {
        // ignore storage error
      }
      setBrowserNotifsEnabled(false);
      setSecurityBanner('Notificações do navegador desativadas neste dispositivo.');
      return;
    }
    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
    }
    if (perm !== 'granted') {
      setSecurityError(
        'Permissão bloqueada no navegador. Habilite notificações nas configurações do site para receber alertas.'
      );
      return;
    }
    try {
      localStorage.setItem(BROWSER_NOTIF_KEY, '1');
    } catch {
      // ignore storage error
    }
    setBrowserNotifsEnabled(true);
    setSecurityBanner('Alertas em tempo real ativados para este navegador.');
  };

  const handleExportOwnData = async () => {
    setSecurityError(null);
    setSecurityBanner(null);
    setExportBusy(true);
    try {
      const payload = await exportOwnAccountData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `solvex-dados-${viewer.username}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setSecurityBanner('Arquivo JSON com seus dados exportado.');
    } catch (err) {
      setSecurityError(formatReadableError(err));
    } finally {
      setExportBusy(false);
    }
  };

  const handleDeleteOwnAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityError(null);
    setDeleteBusy(true);
    try {
      await deleteOwnAccount(deleteConfirmUsername);
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      setSecurityError(formatReadableError(err));
      setDeleteBusy(false);
    }
  };

  return (
    <div className="container-xl py-3 py-md-4">
      {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}

      <div className="sx-card overflow-hidden mb-4">
        <div className="sx-cover-box">
          <img
            src={profileUser.coverUrl}
            decoding="async"
            className="w-100 h-100 object-fit-cover"
            alt="Capa do perfil"
          />
          <div className="sx-cover-scrim" />
          {isOwn && (
            <div className="position-absolute top-0 end-0 m-2 m-sm-3">
              <label className="btn btn-secondary btn-sm mb-0" style={{ cursor: 'pointer' }}>
                <i className="fa fa-camera me-1" />
                <span className="d-none d-sm-inline">Alterar Capa</span>
                <span className="d-sm-none">Capa</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="d-none"
                  onChange={(e) => handleUploadImage('coverUrl', e.target.files?.[0])}
                />
              </label>
            </div>
          )}
        </div>

        <div className="p-3 p-sm-4">
          <div className="sx-profile-hero-row d-flex flex-column flex-md-row align-items-md-end justify-content-between gap-3">
            <div className="d-flex flex-column flex-sm-row align-items-center align-items-sm-end text-center text-sm-start gap-2 gap-sm-3 min-w-0">
              <div className="position-relative flex-shrink-0">
                <UserAvatar user={profileUser} size={112} className="sx-avatar-lg" />
                {isOwn && (
                  <label
                    className="btn btn-primary btn-sm rounded-circle p-0 d-flex align-items-center justify-content-center position-absolute bottom-0 end-0 m-1"
                    style={{ width: 36, height: 36, cursor: 'pointer', zIndex: 4 }}
                    title="Alterar foto"
                  >
                    <i className="fa fa-camera" style={{ fontSize: 13 }} />
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="d-none"
                      onChange={(e) => handleUploadImage('avatarUrl', e.target.files?.[0])}
                    />
                  </label>
                )}
              </div>

              <div className="pb-1 min-w-0">
                <div className="d-flex flex-wrap align-items-center justify-content-center justify-content-sm-start gap-2 mb-1">
                  <h1 className="h4 h3-sm mb-0">{profileUser.fullname}</h1>
                  <UserAvatar
                    user={{ ...profileUser, avatarUrl: profileUser.avatarUrl }}
                    size={0}
                    showOnlineText
                  />
                </div>
                <div className="mb-1 d-flex justify-content-center justify-content-sm-start">
                  <RankBadge xp={profileUser.xp} showXp />
                </div>
                <div className="sx-meta-line justify-content-center justify-content-sm-start">
                  <span>@{profileUser.username}</span>
                  <span aria-hidden="true">·</span>
                  <span>{profileUser.specialty}</span>
                </div>
              </div>
            </div>

            <div className="d-flex flex-wrap gap-2 w-100 w-md-auto">
              {!isOwn ? (
                <>
                  {isFriend ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm flex-grow-1 flex-md-grow-0 text-nowrap"
                      disabled={busyConnection}
                      onClick={() => runConnectionAction(() => removeConnection(profileUser.uid))}
                    >
                      <i className="fa fa-user-xmark me-1" />
                      Desconectar
                    </button>
                  ) : requestSent ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm flex-grow-1 flex-md-grow-0 text-nowrap"
                      disabled={busyConnection}
                      onClick={() => runConnectionAction(() => removeConnection(profileUser.uid))}
                    >
                      <i className="fa fa-clock me-1" />
                      Cancelar Solicitação
                    </button>
                  ) : requestReceived ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm flex-grow-1 flex-md-grow-0 text-nowrap"
                      disabled={busyConnection}
                      onClick={() => runConnectionAction(() => acceptFriendRequest(profileUser.uid))}
                    >
                      <i className="fa fa-check me-1" />
                      Aceitar Conexão
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm flex-grow-1 flex-md-grow-0 text-nowrap"
                      disabled={busyConnection}
                      onClick={() => runConnectionAction(() => sendFriendRequest(profileUser.uid), false)}
                    >
                      <i className="fa fa-user-plus me-1" />
                      Conectar
                    </button>
                  )}
                  <Link
                    to={`/messages/message/${profileUser.username}`}
                    className="btn btn-primary btn-sm flex-grow-1 flex-md-grow-0 text-nowrap"
                  >
                    <i className="fa fa-envelope me-1" />
                    Mensagem
                  </Link>
                  <button
                    type="button"
                    className="btn btn-outline-danger btn-sm text-nowrap"
                    title="Denunciar usuário"
                    onClick={() => setReportOpen(true)}
                  >
                    <i className="fa fa-flag me-1" />
                    Denunciar
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to={`/u/${profileUser.username}/edit`}
                    className="btn btn-secondary btn-sm flex-grow-1 flex-md-grow-0 text-nowrap"
                  >
                    <i className="fa fa-pen me-1" />
                    Editar Perfil
                  </Link>
                  <Link
                    to="/messages/all"
                    className="btn btn-primary btn-sm flex-grow-1 flex-md-grow-0 text-nowrap"
                  >
                    <i className="fa fa-envelope me-1" />
                    Mensagens
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="sx-segmented mt-3 mt-sm-4">
            <Link
              to={`/u/${profileUser.username}`}
              className={`sx-seg-btn ${subpage === 'timeline' ? 'active' : ''}`}
            >
              Linha do Tempo
            </Link>
            <Link
              to={`/u/${profileUser.username}/about`}
              className={`sx-seg-btn ${subpage === 'about' ? 'active' : ''}`}
            >
              Sobre
            </Link>
            <Link
              to={`/u/${profileUser.username}/friends`}
              className={`sx-seg-btn ${subpage === 'friends' ? 'active' : ''}`}
            >
              Conexões ({profileFriends.length})
            </Link>
            <Link
              to={`/u/${profileUser.username}/photos`}
              className={`sx-seg-btn ${subpage === 'photos' ? 'active' : ''}`}
            >
              Evidências ({photos.length})
            </Link>
          </div>
        </div>
      </div>

      {subpage === 'edit' && isOwn ? (
        <div className="d-flex flex-column gap-4">
          <div className="sx-card">
            <div className="sx-card-header">Editar Perfil</div>
            <div className="sx-card-body">
              {savedBanner && (
                <div className="alert alert-success py-2 small mb-3">
                  Configurações do perfil atualizadas.
                </div>
              )}
              <form onSubmit={handleSaveProfile}>
                <div className="row g-3">
                  <div className="col-md-6">
                    <label className="form-label small text-secondary">Nome</label>
                    <input
                      type="text"
                      className="form-control"
                      maxLength={LIMITS.FIRST_NAME_MAX}
                      value={editFirst}
                      onChange={(e) => setEditFirst(e.target.value)}
                      required
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small text-secondary">Sobrenome</label>
                    <input
                      type="text"
                      className="form-control"
                      maxLength={LIMITS.LAST_NAME_MAX}
                      value={editLast}
                      onChange={(e) => setEditLast(e.target.value)}
                      required
                    />
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label small text-secondary">Especialidade / Atuação</label>
                    <input
                      type="text"
                      className="form-control"
                      maxLength={LIMITS.SPECIALTY_MAX}
                      value={editSpecialty}
                      onChange={(e) => setEditSpecialty(e.target.value)}
                    />
                  </div>
                  <div className="col-6 col-md-3">
                    <label className="form-label small text-secondary">Gênero</label>
                    <select
                      className="form-select"
                      value={editGender}
                      onChange={(e) => setEditGender(e.target.value as Gender)}
                    >
                      <option value="male">Masculino</option>
                      <option value="female">Feminino</option>
                      <option value="other">Outro</option>
                    </select>
                  </div>
                  <div className="col-6 col-md-3">
                    <label className="form-label small text-secondary">Nascimento</label>
                    <input
                      type="date"
                      className="form-control"
                      value={editBirthdate}
                      onChange={(e) => setEditBirthdate(e.target.value)}
                    />
                  </div>
                  <div className="col-12">
                    <label className="form-label small text-secondary">Biografia Técnica</label>
                    <textarea
                      className="form-control"
                      rows={3}
                      maxLength={LIMITS.BIO_MAX}
                      value={editBio}
                      onChange={(e) => setEditBio(e.target.value)}
                    />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary mt-3" disabled={savingEdit}>
                  {savingEdit ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </form>
            </div>
          </div>

          <div className="sx-card" id="seguranca">
            <div className="sx-card-header">
              <i className="fa fa-shield-halved me-2 text-danger" />
              Segurança, 2FA &amp; Privacidade da Conta
            </div>
            <div className="sx-card-body d-flex flex-column gap-4">
              {securityError && (
                <div className="alert alert-danger py-2 small mb-0">
                  <i className="fa fa-triangle-exclamation me-2" />
                  {securityError}
                </div>
              )}
              {securityBanner && (
                <div className="alert alert-success py-2 small mb-0">
                  <i className="fa fa-circle-check me-2" />
                  {securityBanner}
                </div>
              )}

              {/* Alterar senha */}
              <form onSubmit={handleChangePassword}>
                <h3 className="h6 mb-3 text-light">Alterar Senha</h3>
                <div className="row g-3">
                  <div className="col-12 col-md-6">
                    <label className="form-label small text-secondary">
                      Nova senha (mín. 6 caracteres)
                    </label>
                    <input
                      type="password"
                      className="form-control"
                      minLength={6}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Digite a nova senha"
                      required
                    />
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label small text-secondary">Confirmar nova senha</label>
                    <input
                      type="password"
                      className="form-control"
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repita a nova senha"
                      required
                    />
                  </div>
                </div>
                <button type="submit" className="btn btn-secondary mt-3" disabled={passwordBusy}>
                  <i className="fa fa-key me-2" />
                  {passwordBusy ? 'Atualizando...' : 'Atualizar Senha'}
                </button>
              </form>

              <hr className="border-secondary border-opacity-25 my-0" />

              {/* 2FA TOTP */}
              <div>
                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                  <div>
                    <h3 className="h6 mb-1 text-light">
                      Autenticação em 2 Fatores (2FA · App Autenticador)
                    </h3>
                    <p className="small text-secondary mb-0">
                      Proteja sua conta com códigos TOTP de 6 dígitos (Google Authenticator, Authy, 1Password).
                    </p>
                  </div>
                  {mfaFactors.length === 0 && !mfaEnrollData && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={mfaBusy}
                      onClick={handleStartMfaEnroll}
                    >
                      <i className="fa fa-qrcode me-1" />
                      {mfaBusy ? 'Preparando...' : 'Ativar 2FA'}
                    </button>
                  )}
                </div>

                {mfaFactors.length > 0 && (
                  <div className="d-flex flex-column gap-2 mt-2">
                    {mfaFactors.map((factor) => (
                      <div
                        key={factor.id}
                        className="p-3 rounded-3 d-flex flex-wrap align-items-center justify-content-between gap-2"
                        style={{
                          background: 'rgba(16, 185, 129, 0.08)',
                          border: '1px solid rgba(16, 185, 129, 0.3)',
                        }}
                      >
                        <div className="small">
                          <i className="fa fa-circle-check text-success me-2" />
                          <strong className="text-light">{factor.friendlyName}</strong>{' '}
                          <span className="text-success fw-semibold">· Ativo</span>
                        </div>
                        {confirmDisableMfaId === factor.id ? (
                          <div className="d-flex gap-2">
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={mfaBusy}
                              onClick={() => handleDisableMfa(factor.id)}
                            >
                              Confirmar remoção
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={mfaBusy}
                              onClick={() => setConfirmDisableMfaId(null)}
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm"
                            onClick={() => setConfirmDisableMfaId(factor.id)}
                          >
                            Desativar 2FA
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {mfaEnrollData && (
                  <form
                    onSubmit={handleVerifyMfaEnroll}
                    className="p-3 rounded-3 mt-3"
                    style={{
                      background: 'rgba(15, 23, 42, 0.72)',
                      border: '1px solid rgba(226, 232, 240, 0.14)',
                    }}
                  >
                    <div className="row g-3 align-items-center">
                      <div className="col-auto">
                        <img
                          src={mfaEnrollData.qrSrc}
                          alt="QR Code para configurar autenticação em 2 fatores"
                          width={148}
                          height={148}
                          className="rounded-2 bg-white p-1"
                        />
                      </div>
                      <div className="col">
                        <p className="small text-light mb-2">
                          1. Escaneie o QR Code acima no seu app autenticador ou insira a chave secreta manualmente:
                        </p>
                        <div className="sx-mono small p-2 rounded-2 bg-black bg-opacity-50 text-break mb-3">
                          {mfaEnrollData.secret}
                        </div>
                        <label htmlFor="profile-mfa-code" className="form-label small text-secondary">
                          2. Digite o código de 6 dígitos para ativar:
                        </label>
                        <div className="d-flex flex-wrap gap-2">
                          <input
                            id="profile-mfa-code"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            className="form-control sx-mono"
                            style={{ maxWidth: 160 }}
                            placeholder="000000"
                            value={mfaVerifyCode}
                            onChange={(e) =>
                              setMfaVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                            }
                            required
                          />
                          <button type="submit" className="btn btn-primary" disabled={mfaBusy}>
                            {mfaBusy ? 'Validando...' : 'Confirmar e Ativar'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setMfaEnrollData(null)}
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    </div>
                  </form>
                )}
              </div>

              <hr className="border-secondary border-opacity-25 my-0" />

              {/* Notificações e Exportação LGPD */}
              <div className="row g-3">
                <div className="col-12 col-md-6">
                  <div
                    className="p-3 rounded-3 h-100 d-flex flex-column justify-content-between gap-2"
                    style={{ border: '1px solid rgba(226, 232, 240, 0.1)' }}
                  >
                    <div>
                      <h4 className="h6 mb-1 text-light">Notificações no Navegador</h4>
                      <p className="small text-secondary mb-0">
                        Receba alertas em tempo real no celular ou computador quando chegarem menções e mensagens.
                      </p>
                    </div>
                    <div>
                      <button
                        type="button"
                        className={`btn btn-sm ${
                          browserNotifsEnabled ? 'btn-secondary' : 'btn-primary'
                        }`}
                        onClick={handleToggleBrowserNotifs}
                      >
                        <i
                          className={`fa ${
                            browserNotifsEnabled ? 'fa-bell-slash' : 'fa-bell'
                          } me-1`}
                        />
                        {browserNotifsEnabled
                          ? 'Desativar Alertas no Dispositivo'
                          : 'Ativar Alertas no Navegador'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="col-12 col-md-6">
                  <div
                    className="p-3 rounded-3 h-100 d-flex flex-column justify-content-between gap-2"
                    style={{ border: '1px solid rgba(226, 232, 240, 0.1)' }}
                  >
                    <div>
                      <h4 className="h6 mb-1 text-light">Portabilidade de Dados (LGPD)</h4>
                      <p className="small text-secondary mb-0">
                        Baixe um arquivo JSON completo com seu perfil, publicações, histórico de XP e projetos do Editor.
                      </p>
                    </div>
                    <div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={exportBusy}
                        onClick={handleExportOwnData}
                      >
                        <i className="fa fa-download me-1" />
                        {exportBusy ? 'Preparando JSON...' : 'Exportar Meus Dados (JSON)'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <hr className="border-secondary border-opacity-25 my-0" />

              {/* Zona de perigo: excluir própria conta */}
              <div
                className="p-3 rounded-3"
                style={{
                  background: 'rgba(239, 68, 68, 0.06)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                }}
              >
                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                  <div>
                    <h4 className="h6 mb-1 text-danger">Excluir Minha Conta</h4>
                    <p className="small text-secondary mb-0">
                      Remove permanentemente seu perfil, publicações, projetos na nuvem e acesso à plataforma.
                    </p>
                  </div>
                  {!deleteOpen && (
                    <button
                      type="button"
                      className="btn btn-outline-danger btn-sm"
                      onClick={() => setDeleteOpen(true)}
                    >
                      <i className="fa fa-trash me-1" />
                      Solicitar Exclusão
                    </button>
                  )}
                </div>

                {deleteOpen && (
                  <form onSubmit={handleDeleteOwnAccount} className="mt-3 pt-3 border-top border-danger border-opacity-25">
                    <label htmlFor="delete-confirm-username" className="form-label small text-light">
                      Para confirmar, digite seu nome de usuário: <strong className="sx-mono">@{viewer.username}</strong>
                    </label>
                    <div className="d-flex flex-wrap gap-2">
                      <input
                        id="delete-confirm-username"
                        type="text"
                        className="form-control sx-mono"
                        style={{ maxWidth: 260 }}
                        placeholder={viewer.username}
                        value={deleteConfirmUsername}
                        onChange={(e) => setDeleteConfirmUsername(e.target.value)}
                        required
                      />
                      <button
                        type="submit"
                        className="btn btn-danger"
                        disabled={
                          deleteBusy ||
                          deleteConfirmUsername.trim().replace(/^@+/, '').toLowerCase() !==
                            viewer.username.toLowerCase()
                        }
                      >
                        {deleteBusy ? 'Excluindo conta...' : 'Excluir Conta Permanentemente'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={deleteBusy}
                        onClick={() => {
                          setDeleteOpen(false);
                          setDeleteConfirmUsername('');
                        }}
                      >
                        Cancelar
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : subpage === 'about' ? (
        <div className="row g-4">
          <div className="col-lg-7">
            <div className="sx-card mb-4">
              <div className="sx-card-header">Sobre {profileUser.fullname}</div>
              <div className="sx-card-body">
                <p className="mb-2">
                  <strong>Especialidade:</strong> {profileUser.specialty}
                </p>
                <p className="mb-2">
                  <strong>Biografia:</strong> {profileUser.bio || 'Nenhuma biografia informada.'}
                </p>
                <p className="mb-0">
                  <strong>Usuário:</strong> @{profileUser.username}
                </p>
              </div>
            </div>

            {isOwn && (
              <div className="sx-card">
                <div className="sx-card-header">Histórico de Condecorações & XP</div>
                <div className="sx-card-body py-2">
                  {xpEvents.length === 0 ? (
                    <p className="small text-secondary mb-0 py-2">
                      Publique análises técnicas, crie ambientes de ensino ou conclua aulas para acumular XP.
                    </p>
                  ) : (
                    xpEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="d-flex align-items-center justify-content-between py-2 border-bottom small"
                        style={{ borderColor: 'rgba(226,232,240,0.06)' }}
                      >
                        <div>
                          <div className="text-light">{ev.label}</div>
                          <div style={{ fontSize: 11, color: '#94a3b8' }}>
                            {friendlyTime(ev.createdAt)}
                          </div>
                        </div>
                        <span className="fw-semibold tabular-nums text-danger">+{ev.points} XP</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
          <div className="col-lg-5">
            <RankProgressCard xp={profileUser.xp} />
          </div>
        </div>
      ) : subpage === 'friends' ? (
        <div className="sx-card">
          <div className="sx-card-header">Conexões ({profileFriends.length})</div>
          <div className="sx-card-body">
            {profileFriends.length === 0 ? (
              <p className="text-secondary mb-0">Nenhuma conexão registrada ainda.</p>
            ) : (
              <div className="row g-3">
                {profileFriends.map((fr) => (
                  <div key={fr.uid} className="col-12 col-sm-6 col-lg-4">
                    <div
                      className="p-3 rounded-3 d-flex align-items-center gap-3 min-w-0"
                      style={{ border: '1px solid rgba(226,232,240,0.08)' }}
                    >
                      <UserAvatar user={fr} size={48} />
                      <div className="overflow-hidden min-w-0">
                        <Link
                          to={`/u/${fr.username}`}
                          className="fw-semibold d-block text-truncate text-light"
                        >
                          {fr.fullname}
                        </Link>
                        <RankBadge xp={fr.xp} compact />
                        <div className="small text-truncate mt-1" style={{ color: '#94a3b8' }}>
                          {fr.specialty}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : subpage === 'photos' ? (
        <div className="sx-card">
          <div className="sx-card-header">Evidências e Imagens ({photos.length})</div>
          <div className="sx-card-body">
            {photos.length === 0 ? (
              <p className="text-secondary mb-0">Nenhuma imagem compartilhada ainda.</p>
            ) : (
              <div className="sx-fb-photo-grid">
                {photos.map((ph) => (
                  <Link
                    key={ph.post.id}
                    to={`/post/view/${ph.post.id}`}
                    className="sx-fb-photo-tile"
                    aria-label="Ver evidência"
                  >
                    <img
                      src={ph.post.imageUrl}
                      loading="lazy"
                      decoding="async"
                      alt="Evidência"
                    />
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="row g-4">
          <div className="col-lg-8">
            {isOwn && (
              <WallComposer
                wallType="user"
                wallOwnerUid={profileUser.uid}
                friends={profileFriends}
                onPostCreated={() => loadProfile(true)}
              />
            )}
            {posts.length === 0 ? (
              <div className="sx-card">
                <div className="sx-card-body text-center py-4 text-secondary">
                  Nenhuma publicação nesta linha do tempo.
                </div>
              </div>
            ) : (
              posts.map((item) => (
                <WallPostCard
                  key={item.post.id}
                  item={item}
                  onRefresh={() => loadProfile(true)}
                />
              ))
            )}
          </div>

          <div className="col-lg-4">
            <div className="mb-3">
              <RankProgressCard xp={profileUser.xp} />
            </div>

            <div className="sx-card mb-3">
              <div className="sx-card-header">Sobre</div>
              <div className="sx-card-body">
                <p className="small mb-2" style={{ color: '#cbd5e1' }}>
                  {profileUser.bio || 'Sem biografia cadastrada.'}
                </p>
                <div className="small" style={{ color: '#94a3b8' }}>
                  @{profileUser.username} · {profileUser.specialty}
                </div>
              </div>
            </div>

            <div className="sx-card">
              <div className="sx-card-header">Conexões ({profileFriends.length})</div>
              <div className="sx-card-body">
                {profileFriends.length === 0 ? (
                  <p className="small mb-0" style={{ color: '#94a3b8' }}>
                    Sem conexões ainda.
                  </p>
                ) : (
                  <div className="row g-2">
                    {profileFriends.slice(0, 6).map((fr) => (
                      <div key={fr.uid} className="col-4 text-center">
                        <Link to={`/u/${fr.username}`} className="d-block">
                          <img
                            src={fr.avatarUrl}
                            loading="lazy"
                            decoding="async"
                            className="img-fluid rounded object-fit-cover mb-1"
                            style={{ aspectRatio: '1/1' }}
                            alt={fr.fullname}
                            referrerPolicy="no-referrer"
                          />
                          <div className="small text-truncate text-light" style={{ fontSize: 12 }}>
                            {fr.firstName}
                          </div>
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {reportOpen && !isOwn && (
        <ReportModal
          targetType="user"
          targetId={profileUser.uid}
          targetUid={profileUser.uid}
          targetLabel={`${profileUser.fullname} (@${profileUser.username})`}
          onClose={() => setReportOpen(false)}
        />
      )}
    </div>
  );
};
