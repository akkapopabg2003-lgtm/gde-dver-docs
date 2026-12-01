const root = document.querySelector('#intake-app');

if (!root) throw new Error('Intake form container not found');

let createClient;
try {
  ({ createClient } = await import('https://esm.sh/@supabase/supabase-js@2.119.2'));
} catch (error) {
  root.textContent = 'Не удалось загрузить библиотеку Supabase. Обновите страницу позже.';
  throw error;
}

const config = window.SUPABASE_CONFIG;
if (!config?.url || !config?.anonKey) {
  root.textContent = 'Настройки подключения не найдены. Проверьте публикацию документации.';
  throw new Error('Supabase config missing');
}

const supabase = createClient(config.url, config.anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(['txt', 'md', 'pdf', 'docx', 'png', 'jpg', 'jpeg']);
const esc = (value) => String(value ?? '');

root.innerHTML = `
  <section class="intake-panel">
    <div id="intake-status" role="status" aria-live="polite">Проверяем авторизацию…</div>

    <form id="intake-login">
      <h2>Вход в приёмную</h2>
      <p>Используйте ту же электронную почту и пароль, что и в приложении «Где дверь?».</p>
      <label for="intake-email">Электронная почта</label>
      <input id="intake-email" type="email" autocomplete="username" required>
      <label for="intake-password">Пароль</label>
      <input id="intake-password" type="password" autocomplete="current-password" required>
      <button type="submit">Войти</button>
    </form>

    <div id="intake-workspace" hidden>
      <div class="intake-account">
        <span>Вы вошли как <strong id="intake-user"></strong></span>
        <button id="intake-logout" type="button" class="intake-secondary">Выйти</button>
      </div>

      <hr>
      <h2>Отправить текст</h2>
      <form id="intake-text-form">
        <label for="intake-title">Название</label>
        <input id="intake-title" maxlength="200" required>
        <label for="intake-content">Текст материала</label>
        <textarea id="intake-content" rows="8" maxlength="200000" required></textarea>
        <button type="submit">Отправить текст</button>
      </form>

      <hr>
      <h2>Загрузить файлы</h2>
      <p>Можно выбрать несколько файлов за один раз. Поддерживаются TXT, Markdown, PDF, DOCX и изображения JPG/PNG. Максимум — 20 МБ на файл.</p>
      <form id="intake-file-form">
        <label for="intake-file-title">Общее название (необязательно)</label>
        <input id="intake-file-title" maxlength="200">
        <label for="intake-file">Файлы</label>
        <input id="intake-file" type="file" required multiple accept=".txt,.md,.pdf,.docx,.png,.jpg,.jpeg">
        <button type="submit">Загрузить выбранные файлы</button>
      </form>

      <hr>
      <div class="intake-list-heading">
        <h2>Мои материалы</h2>
        <button id="intake-refresh" type="button" class="intake-secondary">Обновить</button>
      </div>
      <div id="intake-items" aria-live="polite"></div>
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
  loginForm.hidden = Boolean(user);
  workspace.hidden = !user;
  document.querySelector('#intake-user').textContent = user?.email || '';
}

function addText(parent, tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
}

async function loadItems() {
  itemsBox.textContent = 'Загружаем материалы…';
  const { data, error } = await supabase
    .from('docs_intake_items')
    .select('id,title,content,source_kind,original_filename,mime_type,storage_path,processing_status,created_at')
    .order('created_at', { ascending: false });

  if (error) {
    itemsBox.textContent = 'Не удалось загрузить материалы: ' + error.message;
    return;
  }

  itemsBox.replaceChildren();
  if (!data?.length) {
    itemsBox.textContent = 'Пока материалов нет.';
    return;
  }

  for (const item of data) {
    const article = document.createElement('article');
    article.className = 'intake-item';
    addText(article, 'h3', item.title || item.original_filename || 'Без названия');
    addText(
      article,
      'p',
      `${item.source_kind === 'file' ? 'Файл' : 'Текст'} · ${item.processing_status} · ${new Date(item.created_at).toLocaleString()}`,
      'intake-item-meta'
    );

    if (item.source_kind === 'text') {
      const details = document.createElement('details');
      addText(details, 'summary', 'Открыть текст');
      const body = addText(details, 'pre', item.content || 'Текст отсутствует.', 'intake-item-content');
      body.setAttribute('dir', 'auto');
      article.append(details);
    } else if (item.storage_path) {
      const download = document.createElement('button');
      download.type = 'button';
      download.className = 'intake-secondary';
      download.textContent = 'Открыть / скачать файл';
      download.addEventListener('click', async () => {
        download.disabled = true;
        download.textContent = 'Готовим ссылку…';
        const { data: signed, error: signedError } = await supabase.storage
          .from('docs-intake')
          .createSignedUrl(item.storage_path, 60);
        if (signedError) {
          message('Не удалось открыть файл: ' + signedError.message);
        } else {
          const link = document.createElement('a');
          link.href = signed.signedUrl;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.download = item.original_filename || 'material';
          document.body.append(link);
          link.click();
          link.remove();
        }
        download.disabled = false;
        download.textContent = 'Открыть / скачать файл';
      });
      article.append(download);
    }

    itemsBox.append(article);
  }
}

async function refreshSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    message('Ошибка авторизации: ' + error.message);
    return;
  }
  const user = data.session?.user || null;
  showWorkspace(user);
  if (user) {
    message('Вы вошли в приёмную. Ваши материалы доступны только вашему аккаунту.');
    await loadItems();
  } else {
    message('Войдите, используя аккаунт приложения «Где дверь?».');
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = loginForm.querySelector('button[type="submit"]');
  submit.disabled = true;
  message('Выполняется вход…');
  const email = document.querySelector('#intake-email').value.trim();
  const passwordInput = document.querySelector('#intake-password');
  const { error } = await supabase.auth.signInWithPassword({ email, password: passwordInput.value });
  passwordInput.value = '';
  submit.disabled = false;
  if (error) {
    message('Не удалось войти. Проверьте почту и пароль: ' + error.message);
    return;
  }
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
  const form = event.currentTarget;
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  message('Отправляем текст…');
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    message('Сессия завершилась. Войдите снова.');
    submit.disabled = false;
    return;
  }
  const title = document.querySelector('#intake-title').value.trim();
  const content = document.querySelector('#intake-content').value.trim();
  const { error } = await supabase.from('docs_intake_items').insert({
    owner_id: user.id, source_kind: 'text', title, content
  });
  submit.disabled = false;
  if (error) {
    message('Не удалось отправить текст: ' + error.message);
    return;
  }
  form.reset();
  message('Текст успешно отправлен.');
  await loadItems();
});

document.querySelector('#intake-file-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('button[type="submit"]');
  const files = Array.from(document.querySelector('#intake-file').files || []);
  if (!files.length) {
    message('Сначала выберите файлы.');
    return;
  }
  for (const file of files) {
    const extension = file.name.split('.').pop().toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(extension)) {
      message('Формат файла «' + file.name + '» не поддерживается.');
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      message('Файл «' + file.name + '» больше 20 МБ.');
      return;
    }
  }

  submit.disabled = true;
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    message('Сессия завершилась. Войдите снова.');
    submit.disabled = false;
    return;
  }

  const sharedTitle = document.querySelector('#intake-file-title').value.trim();
  let completed = 0;
  for (const file of files) {
    message(`Загружаем ${completed + 1} из ${files.length}: ${file.name}`);
    const safeName = file.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120);
    const path = `${user.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await supabase.storage
      .from('docs-intake')
      .upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });

    if (uploadError) {
      message('Не удалось загрузить «' + file.name + '»: ' + uploadError.message);
      break;
    }

    const { error: insertError } = await supabase.from('docs_intake_items').insert({
      owner_id: user.id,
      source_kind: 'file',
      title: sharedTitle || file.name,
      original_filename: file.name,
      mime_type: file.type || null,
      storage_path: path
    });

    if (insertError) {
      await supabase.storage.from('docs-intake').remove([path]);
      message('Файл «' + file.name + '» загружен, но запись не создана: ' + insertError.message);
      break;
    }
    completed += 1;
  }

  submit.disabled = false;
  if (completed === files.length) {
    form.reset();
    message(`Готово: загружено файлов — ${completed}.`);
  } else if (completed > 0) {
    message(`Загружено ${completed} из ${files.length}. Остальные файлы не отправлены из-за ошибки.`);
  }
  await loadItems();
});

document.querySelector('#intake-refresh').addEventListener('click', () => {
  loadItems().catch((error) => message('Ошибка обновления: ' + error.message));
});

supabase.auth.onAuthStateChange((_event, session) => {
  const user = session?.user || null;
  showWorkspace(user);
  if (user) {
    loadItems().catch((error) => message('Не удалось обновить список: ' + error.message));
  } else {
    itemsBox.replaceChildren();
  }
});

refreshSession().catch((error) => {
  message('Ошибка запуска приёмной: ' + error.message);
  console.error('Intake initialization error:', error);
});
