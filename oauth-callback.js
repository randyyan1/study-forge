(() => {
  const q = new URLSearchParams(location.search);
  const payload = {
    sfOauth: 1,
    code: q.get('code') || '',
    state: q.get('state') || '',
    error: q.get('error') || ''
  };
  if (window.opener) {
    window.opener.postMessage(payload, location.origin);
    window.close();
    return;
  }
  const next = new URL('index.html', location.href);
  next.searchParams.set('sf_oauth', '1');
  if (payload.code) next.searchParams.set('code', payload.code);
  if (payload.state) next.searchParams.set('state', payload.state);
  if (payload.error) next.searchParams.set('error', payload.error);
  location.replace(next.href);
})();
