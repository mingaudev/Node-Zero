# NodeZero

NodeZero é uma engine multiplayer de navegador com editor integrado, inspirada em braains.io, Among Us, Minecraft, modd.io e Godot.

## Visão geral da engine

- **Frontend:** HTML5 Canvas + JavaScript + Matter.js para física básica.
- **Backend:** Node.js + Express + Socket.IO para multiplayer em tempo real.
- **Persistência:** Firebase Firestore para salvar usuários, mundos, servidores e progressos.
- **Editor:** Editor de jogos no navegador com sprites, animações, física e colisões.
- **Gameplay:** Sistema impostor/alien, fantasma admin, chat global/local, comandos de administração, múltiplos mapas e transições.

## Funcionalidades principais

- Login simples (nome + senha)
- Dashboard com lista de servidores públicos e servidores criados pelo usuário
- Editor de mundo com sprites, física, colisões e animações
- Gameplay multiplayer com impostor/alien e fantasma dev
- Menu ESC de poder para admins
- Chat com balões de fala, mensagens globais e comandos no estilo roams.io
- Firebase para persistência de dados e retenção entre deploys
- Estrutura pronta para deploy no Render

## Como usar

1. Copie `.env.example` para `.env`.
2. Configure `FIREBASE_SERVICE_ACCOUNT` com seu JSON do Firebase.
3. Defina `MINGAU_PASSWORD` em seu `.env` ou variável de ambiente para o administrador `Mingau`.
4. Instale dependências: `npm install`.
5. Rode localmente: `npm start`.

## Deploy no Render

- Use `render.yaml` para criar o serviço Node.
- Adicione as variáveis de ambiente `PORT` e `FIREBASE_SERVICE_ACCOUNT`.
- Configure um serviço de uptime externo para manter o app ativo.

## Nota importante

O servidor reaplica estado a partir do Firebase, então configurações, servidores e mundos não são perdidos após deploys. Partidas ativas podem desconectar durante redeploys, mas o mundo e dados persistentes retornam ao reiniciar.
