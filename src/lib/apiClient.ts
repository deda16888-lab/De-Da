export async function apiFetchJson<T>(
  url: string,
  getToken: () => Promise<string>,
  init?: RequestInit
): Promise<T> {
  const token = await getToken();
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers,
      credentials: 'same-origin',
    });
  } catch (err) {
    console.error(`Network error calling ${url}:`, err);
    throw new Error(
      'Unable to reach the server while uploading. Please check your connection and click Retry.'
    );
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Request failed (${res.status})`);
  }

  return (await res.json()) as T;
}

export async function apiFetchBlob(
  url: string,
  getToken: () => Promise<string>,
  init?: RequestInit
): Promise<{ blob: Blob; contentDisposition: string | null }> {
  const token = await getToken();
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Download failed (${res.status})`);
  }

  return {
    blob: await res.blob(),
    contentDisposition: res.headers.get('Content-Disposition'),
  };
}
