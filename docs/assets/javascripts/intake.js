const root = document.querySelector('#intake-app');

window.addEventListener('error', (event) => {
  if (root) root.textContent = 'Ошибка JavaScript: ' + event.message;
});

window.addEventListener('unhandledrejection', (event) => {
  if (root) root.textContent = 'Ошибка выполнения: ' + (event.reason?.message || event.reason);
});

let createClient;

try {
  ({ createClient } = await import('https://esm.sh/@supabase/supabase-js@2'));
} catch (error) {
  console.error('Supabase library loading error:', error);
  if (root) root.textContent = 'Не удалось загрузить библиотеку Supabase: ' + error.message;
  throw error;
}

const config = window.SUPABASE_CONFIG;

if (!config?.url || !config?.anonKey) {
  if (root) root.textContent = 'Не удалось загрузить настройки подключения.';
  throw new Error('Supabase config missing');
}

if (!root) throw new Error('Intake form container not found');

const supabase = createClient(config.url, config.anonKey, {
  auth: { persistSession: true, autoRefreshToken: true }
});

root.innerHTML = `
  <section class="intake-panel">
    <div id="intake-status" role="status">Проверяем авторизацию…</div>

    <form id="intake-login">
      <h2>Вход в приёмную</h2>
      <label for="intake-email">Электронная почта</label>
      <input id="intake-email" type="email" autocomplete="username" required>
      <label for="intake-password">Пароль</label>
      <input id="intake-password" type="password" autocomplete="current-password" required>
      <button type="submit">Войти</button>
    </form>

    <div id="intake-workspace" hidden>
      <p>Вы вошли как <strong id="intake-user"></strong></p>
      <button id="intake-logout" type="button">Выйти</button>

      <hr>
      <h2>Отправить текст</h2>
      <form id="intake-text-form">
        <label for="intake-title">Название</label>
        <input id="intake-title" maxlength="200" required>
        <label for="intake-content">Текст материала</label>
        <textarea id="intake-content" rows="8" required></textarea>
        <button type="submit">Отправить текст</button>
      </form>

      <hr>
      <h2>Загрузить файл</h2>
      <form id="intake-file-form">
        <label for="intake-file-title">Название материала</label>
        <input id="intake-file-title" maxlength="200">
        <label for="intake-file">Файл (до 20 МБ)</label>
        <input id="intake-file" type="file" required
          accept=".txt,.md,.pdf,.docx,.png,.jpg,.jpeg">
        <button type="submit">Загрузить файл</button>
      </form>

      <hr>
      <h2>Мои материалы</h2>
      <button id="intake-refresh" type="button">Обновить список</button>
      <div id="intake-items"></div>
    </div>
  </section>
`;

const status = document.querySelector('#intake-status');
const loginForm = document.querySelector('#intake-login');
const workspace = document.querySelector('#intake-workspace');
const itemsBox = document.querySelector('#intake-items');

function message(text) {
  status.textContent = text;
}

function showWorkspace(user) {
  loginForm.hidden = !!user;
  workspace.hidden = !user;
  document.querySelector('#intake-user').textContent = user?.email || '';
}

async function loadItems() {
  itemsBox.textContent = 'Загружаем материалы…';

  const { data, error } = await supabase
    .from('docs_intake_items')
    .select('id, title, source_kind, original_filename, processing_status, created_at')
    .order('created_at', { ascending: false });

  if (error) {
    itemsBox.textContent = 'Не удалось загрузить материалы: ' + error.message;
    return;
  }

  itemsBox.replaceChildren();

  if (!data.length) {
    itemsBox.textContent = 'Пока материалов нет.';
    return;
  }

  for (const item of data) {
    const article = document.createElement('article');
    const heading = document.createElement('h3');
    const details = document.createElement('p');

    heading.textContent = item.title || item.original_filename || 'Без названия';
    details.textContent =
      `${item.source_kind === 'file' ? 'Файл' : 'Текст'} · ` +
      `${item.processing_status} · ` +
      new Date(item.created_at).toLocaleString();

    article.append(heading, details);
    itemsBox.append(article);
  }
}

async function refreshSession() {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    message('Ошибка авторизации: ' + error.message);
    return;
  }

  showWorkspace(data.session?.user || null);

  if (data.session?.user) {
    message('Вы вошли в приёмную.');
    await loadItems();
  } else {
    message('Войдите, используя аккаунт приложения «Где дверь?».');
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  message('Выполняется вход…');

  const email = document.querySelector('#intake-email').value.trim();
  const password = document.querySelector('#intake-password').value;

  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    message('Не удалось войти: ' + error.message);
    return;
  }

  document.querySelector('#intake-password').value = '';
  await refreshSession();
});

document.querySelector('#intake-logout').addEventListener('click', async () => {
  const { error } = await supabase.auth.signOut();
  if (error) {
    message('Ошибка выхода: ' + error.message);
    return;
  }
  showWorkspace(null);
  message('Вы вышли из приёмной.');
});

document.querySelector('#intake-text-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  message('Отправляем текст…');

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    message('Сначала войдите в аккаунт.');
    return;
  }

  const title = document.querySelector('#intake-title').value.trim();
  const content = document.querySelector('#intake-content').value.trim();

  const { error } = await supabase.from('docs_intake_items').insert({
    owner_id: user.id,
    source_kind: 'text',
    title,
    content
  });

  if (error) {
    message('Не удалось отправить текст: ' + error.message);
    return;
  }

  event.target.reset();
  message('Текст успешно отправлен.');
  await loadItems();
});

document.querySelector('#intake-file-form').addEventListener('submit', async (event) => {
  event.preventDefault();

  const fileInput = document.querySelector('#intake-file');
  const file = fileInput.files[0];

  if (!file) {
    message('Сначала выберите файл.');
    return;
  }

  if (file.size > 20 * 1024 * 1024) {
    message('Файл больше 20 МБ. Выберите файл поменьше.');
    return;
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    message('Сначала войдите в аккаунт.');
    return;
  }

  message('Загружаем файл…');

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${user.id}/${crypto.randomUUID()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from('docs-intake')
    .upload(path, file, { contentType: file.type || 'application/octet-stream' });

  if (uploadError) {
    message('Не удалось загрузить файл: ' + uploadError.message);
    return;
  }

  const title = document.querySelector('#intake-file-title').value.trim();

  const { error: insertError } = await supabase.from('docs_intake_items').insert({
    owner_id: user.id,
    source_kind: 'file',
    title: title || file.name,
    original_filename: file.name,
    mime_type: file.type || null,
    storage_path: path
  });

  if (insertError) {
    await supabase.storage.from('docs-intake').remove([path]);
    message('Файл загружен, но запись не создана: ' + insertError.message);
    return;
  }

  event.target.reset();
  message('Файл успешно загружен.');
  await loadItems();
});

supabase.auth.onAuthStateChange((_event, session) => {
  const user = session?.user || null;
  showWorkspace(user);
  if (user) {
    loadItems().catch((error) => {
      message('Не удалось обновить список: ' + error.message);
    });
  }
});

refreshSession().catch((error) => {
  message('Ошибка запуска приёмной: ' + error.message);
  console.error('Intake initialization error:', error);
});
