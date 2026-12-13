export const COMPOSE_SCOPE = 'https://www.googleapis.com/auth/gmail.compose';
let googleScript;

export function loadGoogleIdentity() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve(globalThis.google.accounts.oauth2);
  if (googleScript) return googleScript;
  googleScript = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    let timer;
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error('Přihlášení Google se nenačetlo. Zkontrolujte připojení nebo použijte ruční přílohu.'));
    };
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      clearTimeout(timer);
      const oauth = globalThis.google?.accounts?.oauth2;
      if (oauth) resolve(oauth); else fail();
    };
    script.onerror = fail;
    timer = setTimeout(fail, 15000);
    document.head.appendChild(script);
  }).catch(error => {
    googleScript = undefined;
    throw error;
  });
  return googleScript;
}

export function gmailGuest(clientId) {
  function authorize() {
    const oauth = globalThis.google?.accounts?.oauth2;
    if (!oauth) return Promise.reject(new Error('Přihlášení Google se ještě načítá.'));
    return new Promise((resolve, reject) => {
      const client = oauth.initTokenClient({
        client_id: clientId,
        scope: COMPOSE_SCOPE,
        include_granted_scopes: false,
        callback: token => {
          if (!token?.access_token || !oauth.hasGrantedAllScopes(token, COMPOSE_SCOPE)) {
            reject(new Error('Přístup pro koncepty nebyl povolen. Žádný koncept jsme nevytvořili.'));
            return;
          }
          resolve(token.access_token);
        },
        error_callback: error => reject(new Error(error?.type === 'popup_failed_to_open'
          ? 'Prohlížeč neotevřel přihlášení Google. Povolte vyskakovací okno nebo použijte ruční přílohu.'
          : 'Přihlášení Google bylo zavřeno. Žádný koncept jsme nevytvořili.'))
      });
      client.requestAccessToken({prompt:'select_account'});
    });
  }
  return {warmUp:loadGoogleIdentity, authorize};
}
