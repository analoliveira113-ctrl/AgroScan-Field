# AgroScan Field 🌱

Aplicativo mobile para monitoramento de pragas em lavouras. Técnicos agrícolas registram a cultura, o nível de infestação, uma fotografia da folha e as coordenadas GPS da amostra.

## Tecnologias

- Vite + React
- Tailwind CSS
- Capacitor
- `@capacitor/camera`
- `@capacitor/geolocation`
- `@capacitor/local-notifications`
- Supabase Auth, Database e Storage
- GitHub Actions para gerar APK Android

## 1. Requisitos

- Node.js 22 (ou versão LTS compatível)
- npm
- Conta/projeto no Supabase
- Android Studio e Android SDK para compilar localmente (opcional se usar GitHub Actions)

## 2. Instalar e executar

```bash
npm install
```

Crie o arquivo `.env.local` na raiz, usando `.env.example` como modelo:

```env
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=SUA_CHAVE_PUBLICA_ANON
```

No painel Supabase, obtenha Project URL e a chave pública (anon/publishable) em **Project Settings → API**. Nunca use `service_role` no aplicativo.

Execute:

```bash
npm run dev
```

## 3. Configurar o Supabase

1. Abra o **SQL Editor** do projeto Supabase.
2. Execute todo o conteúdo de `supabase/schema.sql`.
3. Confira se a tabela `public.pragas_registros` foi criada.
4. Confira se o bucket `fotos-lavoura` foi criado.
5. Configure a confirmação de e-mail em **Authentication → Providers → Email**, conforme a regra adotada no projeto. Se a confirmação estiver ativa, o usuário precisa confirmar o e-mail antes de entrar.

O SQL ativa RLS e restringe cada usuário autenticado aos próprios registros. O bucket é público para leitura, conforme o enunciado, mas upload/alteração/exclusão ficam restritos à pasta com o UUID do usuário.

## 4. Gerar o projeto Android

O `capacitor.config.json` já está configurado.

```bash
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

No Android Studio, aguarde a sincronização do Gradle e execute em um dispositivo/emulador. Para testar câmera, GPS e notificações, prefira um aparelho físico e conceda as permissões solicitadas.

Depois de alterações no React:

```bash
npm run build
npx cap sync android
```

## 5. APK pelo GitHub Actions

1. Crie um repositório GitHub vazio.
2. Envie todo o conteúdo desta pasta para a branch `main`.
3. Abra a aba **Actions**.
4. Execute o workflow **Build Android APK** (ou faça push).
5. Ao terminar, abra a execução e baixe o artefato `AgroScan-Field-debug-apk`.

O workflow gera um APK de depuração (`app-debug.apk`) para demonstração/testes, não um APK assinado de publicação na Play Store.

## Funcionalidades implementadas

- Cadastro e login com Supabase Auth.
- Sessão autenticada para acessar a área de registros.
- Captura de foto usando Capacitor Camera.
- Captura de latitude/longitude usando Capacitor Geolocation.
- Upload da imagem para `fotos-lavoura`.
- Inserção e listagem em `pragas_registros`.
- Edição e exclusão de registros.
- Notificação local ao salvar uma nova amostra com nível `Crítico`.

## Observações importantes para testes

- Câmera, GPS e notificações precisam ser testados no Android nativo. No navegador, permissões e comportamento podem variar.
- A primeira captura de localização pode pedir permissão ao usuário.
- A notificação local exige permissão no Android recente.
- A aplicação usa URL pública para exibir imagens, pois o bucket é público por exigência do enunciado.
- A chave pública do Supabase pode estar no app quando RLS está corretamente configurado. Não coloque a chave `service_role`.
- Antes da entrega, teste login, cadastro, registro com foto/GPS, alerta crítico, edição, exclusão e acesso aos próprios registros com duas contas diferentes.
- O CRUD de registros está implementado. O arquivo SQL inclui políticas para SELECT, INSERT, UPDATE e DELETE. As permissões de Storage também são separadas por usuário.
