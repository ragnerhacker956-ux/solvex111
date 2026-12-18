# Solvex Cybersecurity — Especificação de Segurança Firestore (Phase 0)

## 1. Data Invariants (Invariantes de Dados)
1. **Identidade e Verificação**: Todas as escritas exigem `request.auth != null` e `request.auth.token.email_verified == true`. Nenhum usuário pode definir `uid` ou `authorUid` diferente de `request.auth.uid`.
2. **Isolamento de PII**: Dados sensíveis (`email`, `birthdate`) ficam isolados em `/users/{userId}/private/info` e só podem ser lidos/escritos pelo próprio titular (`userId == request.auth.uid`) ou por um administrador verificado (`isAdmin()`). Perfis públicos em `/users/{userId}` não contêm PII.
3. **Integridade de XP e Patentes**: O campo `xp` em `/users/{userId}` inicia em `0` no cadastro, não pode ser editado via formulário de perfil comum e só pode avançar em incrementos limitados (`<= +100` por operação) acompanhados de registros imutáveis em `/users/{userId}/xpEvents/{eventId}`.
4. **Integridade de Handle**: Cada `@username` é reservado em `/usernames/{usernameLower}` vinculado exclusivamente ao `uid` criador.
5. **Escalonamento de Privilégios Bloqueado**: Nenhum usuário comum pode criar/alterar documentos em `/admins/{userId}`, `/siteSettings/{settingId}` ou `/siteAdminConfig/{configId}`. A verificação administrativa confia exclusivamente em `/admins/{uid}` ou no e-mail verificado `biscato310@gmail.com` com `email_verified == true`.
6. **Integridade de Publicações, Comentários e Reações**: Comentários e reações só existem se o documento pai existir (`exists(...)`). Reações usam o `userId` do autor como ID do documento, impedindo duplicação.
7. **Bloqueio de Estado Terminal em Conexões**: Solicitações em `/friendRequests/{requestId}` iniciam com `status == 'pending'`. Após transição para `'accepted'` ou `'rejected'` pelo destinatário (`toUid`), nenhuma modificação adicional é permitida (exceto por `isAdmin()`).
8. **Comunidades Privadas e Isoladas**: Comunidades em `/groups/{groupId}` não são listáveis por não-membros. Apenas o proprietário (`ownerUid`), membros registrados em `/groups/{groupId}/members/{uid}`, usuários formalmente convidados em `/groups/{groupId}/invites/{uid}` ou administradores podem ler a comunidade. Postagens de comunidade ficam isoladas em `/groups/{groupId}/posts/{postId}` acessíveis exclusivamente a membros.
9. **Ambiente de Treinamento e Aulas**: Ambientes em `/trainingEnvironments/{envId}` só aceitam criação/edição de aulas em `/lessons/{lessonId}` pelo `instructorUid` dono do curso (ou admin). Matrículas em `/enrollments/{userId}` são restritas ao próprio aluno (`isOwner(userId)`), com `completedLessonIds` limitado a 100 itens.
10. **Privacidade Estrita de Mensagens Diretas**: Conversas em `/conversations/{conversationId}` e mensagens em `/conversations/{conversationId}/messages/{messageId}` são acessíveis exclusivamente a `participantA` e `participantB`.
11. **Integridade Temporal**: Todos os campos `createdAt` e `updatedAt` exigem `request.time`.

## 2. The "Dirty Dozen" Payloads (12 Cargas Adversariais)
1. **Identity Spoofing em Post**: Criar em `/posts/p1` com `authorUid: "outro_uid"` diferente de `request.auth.uid` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection em Perfil**: Criar `/users/{uid}` incluindo campo fantasma `isAdmin: true` ou `role: "admin"` -> `PERMISSION_DENIED`.
3. **PII Blanket Read**: Ler `/users/{outroUid}/private/info` autenticado como usuário não-proprietário e não-admin -> `PERMISSION_DENIED`.
4. **Email Spoofing no Admin**: Autenticar com e-mail `biscato310@gmail.com` mas `email_verified: false` e tentar atualizar `/siteSettings/main` -> `PERMISSION_DENIED`.
5. **Resource Poisoning via ID**: Tentar criar `/posts/{id_2000_chars}` com ID acima de 128 chars ou caracteres inválidos -> `PERMISSION_DENIED`.
6. **XP / Patente Forgery**: Usuário comum tentar atualizar `/users/{uid}` definindo `xp: 999999` diretamente -> `PERMISSION_DENIED`.
7. **Unauthorized Group Access / Discovery**: Usuário não-membro e não-convidado tentar ler `/groups/{groupId}` ou `/groups/{groupId}/posts/{postId}` -> `PERMISSION_DENIED`.
8. **Unauthorized Group Join without Invite**: Usuário não-convidado tentar criar `/groups/{groupId}/members/{atacanteUid}` -> `PERMISSION_DENIED`.
9. **Unauthorized Training Lesson Creation**: Usuário que não é `instructorUid` tentar criar aula em `/trainingEnvironments/{envId}/lessons/{lessonId}` -> `PERMISSION_DENIED`.
10. **DM Eavesdropping**: Usuário C tentar ler `/conversations/{uidA}_{uidB}/messages/{msgId}` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Criar post ou curso com `createdAt` retroativo manual no cliente em vez de `serverTimestamp()` (`request.time`) -> `PERMISSION_DENIED`.
12. **Blanket List Query Scraping**: Executar `getDocs(collection(db, 'groups'))` sem filtro para listar comunidades privadas de terceiros -> `PERMISSION_DENIED`.
