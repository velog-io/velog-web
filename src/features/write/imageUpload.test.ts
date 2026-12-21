import { insertImage } from './editorCommands';
import { describe, expect, test } from 'bun:test';
import {
  IMAGE_UPLOAD_AUTH_MESSAGE,
  IMAGE_UPLOAD_RETRY_MESSAGE,
  getConfiguredUploadUrl,
  imageUploadFailureMessage,
  imagesUnresolved,
  pastedImageEdit,
  selectUploadHost,
  uploadFilename,
  uploadPostImage,
} from './imageUpload';

describe('selectUploadHost', () => {
  test('prefers explicit hosts and otherwise uses the proxy host', () => {
    expect(
      selectUploadHost({
        viteApiV3Host: 'https://vite.example/',
        apiV3Host: 'https://api.example',
        proxyHost: 'http://127.0.0.1:3100/proxy/v3',
      }),
    ).toBe('https://vite.example');
    expect(selectUploadHost({ apiV3Host: 'https://api.example/' })).toBe('https://api.example');
    expect(selectUploadHost({ viteApiHost: 'https://files.example' })).toBe('https://files.example');
    expect(selectUploadHost({ proxyHost: 'http://127.0.0.1:3100/proxy/v3/' })).toBe(
      'http://127.0.0.1:3100/proxy/v3',
    );
    expect(selectUploadHost({})).toBeNull();
  });

  test('stays unset when proxy mode is off and no host is configured', () => {
    expect(getConfiguredUploadUrl()).toBeNull();
  });

  test('points the multipart upload at the local proxy when proxy mode is on', () => {
    const previousProxy = process.env.VELOG_LOCAL_PROXY;
    const previousPort = process.env.PORT;
    const previousHost = process.env.API_V3_HOST;
    process.env.VELOG_LOCAL_PROXY = '1';
    process.env.PORT = '3100';
    delete process.env.API_V3_HOST;
    try {
      expect(getConfiguredUploadUrl()).toBe('http://127.0.0.1:3100/proxy/v3/api/files/v3/upload');
    } finally {
      restoreEnv('VELOG_LOCAL_PROXY', previousProxy);
      restoreEnv('PORT', previousPort);
      restoreEnv('API_V3_HOST', previousHost);
    }
  });
});

describe('image upload helpers', () => {
  test('maps auth, network, and other failures to Korean messages', () => {
    expect(imageUploadFailureMessage({ status: 401 })).toBe(IMAGE_UPLOAD_AUTH_MESSAGE);
    expect(imageUploadFailureMessage({ status: 403 })).toBe(IMAGE_UPLOAD_AUTH_MESSAGE);
    expect(imageUploadFailureMessage({ network: true })).toBe(IMAGE_UPLOAD_AUTH_MESSAGE);
    expect(imageUploadFailureMessage()).toBe(IMAGE_UPLOAD_AUTH_MESSAGE);
    expect(imageUploadFailureMessage({ status: 500 })).toBe(IMAGE_UPLOAD_RETRY_MESSAGE);
  });

  test('gives clipboard images a filename the upload API can type', () => {
    expect(uploadFilename({ name: '', type: 'image/png' })).toBe('image.png');
    expect(uploadFilename({ name: 'shot.JPEG', type: 'image/jpeg' })).toBe('shot.JPEG');
    expect(uploadFilename({ name: 'blob', type: 'image/webp' })).toBe('image.webp');
  });

  test('replaces a pasted placeholder and removes it when upload fails', () => {
    const markdown = '앞\n![image](blob:preview)\n뒤';
    expect(pastedImageEdit(markdown, 'blob:preview', 'https://cdn.example/a.png')).toEqual({
      from: markdown.indexOf('blob:preview'),
      to: markdown.indexOf('blob:preview') + 'blob:preview'.length,
      insert: 'https://cdn.example/a.png',
    });
    expect(pastedImageEdit(markdown, 'blob:preview', null)?.insert).toBe('');
    expect(pastedImageEdit(markdown, 'blob:missing', null)).toBeNull();
  });
});

describe('uploadPostImage', () => {
  test('uploads new and existing post images to v3 and returns the CDN path', async () => {
    const previousProxy = process.env.VELOG_LOCAL_PROXY;
    const previousPort = process.env.PORT;
    const previousHost = process.env.API_V3_HOST;
    process.env.VELOG_LOCAL_PROXY = '1';
    process.env.PORT = '3100';
    delete process.env.API_V3_HOST;
    const path = 'https://velog.velcdn.com/images/author/post/id/image.png';
    const file = new File(['png'], 'paste.png', { type: 'image/png' });
    try {
      for (const id of [null, 'post-1']) {
        const calls: Request[] = [];
        const result = await uploadPostImage(file, id, async (input, init) => {
          calls.push(new Request(input, init));
          return Response.json({ path });
        });
        expect(result).toBe(path);
        expect(calls).toHaveLength(1);
        const [request] = calls;
        expect(request.url).toBe('http://127.0.0.1:3100/proxy/v3/api/files/v3/upload');
        expect(request.method).toBe('POST');
        expect(request.credentials).toBe('include');
        const form = await request.formData();
        expect(form.get('type')).toBe('post');
        expect(form.get('ref_id')).toBe(id);
        const image = form.get('image') as File;
        expect(image.name).toBe('paste.png');
        expect(await image.text()).toBe('png');
      }
      for (const invalid of [{}, { path: 'https://media.vlpt.us/images/old.png' }]) {
        await expect(uploadPostImage(file, null, async () => Response.json(invalid)))
          .rejects.toThrow(IMAGE_UPLOAD_RETRY_MESSAGE);
      }
    } finally {
      restoreEnv('VELOG_LOCAL_PROXY', previousProxy);
      restoreEnv('PORT', previousPort);
      restoreEnv('API_V3_HOST', previousHost);
    }
  });

  test('rejects 401, 403, and network errors with the login message', async () => {
    const previousProxy = process.env.VELOG_LOCAL_PROXY;
    const previousPort = process.env.PORT;
    process.env.VELOG_LOCAL_PROXY = '1';
    process.env.PORT = '3100';
    const file = new File([new Uint8Array([1])], 'paste.png', { type: 'image/png' });
    try {
      const unauthorized = async () => new Response('nope', { status: 401 });
      const forbidden = async () => new Response('nope', { status: 403 });
      const offline = async () => {
        throw new TypeError('Failed to fetch');
      };
      await expect(uploadPostImage(file, null, unauthorized)).rejects.toThrow(IMAGE_UPLOAD_AUTH_MESSAGE);
      await expect(uploadPostImage(file, null, forbidden)).rejects.toThrow(IMAGE_UPLOAD_AUTH_MESSAGE);
      await expect(uploadPostImage(file, null, offline)).rejects.toThrow(IMAGE_UPLOAD_AUTH_MESSAGE);
    } finally {
      restoreEnv('VELOG_LOCAL_PROXY', previousProxy);
      restoreEnv('PORT', previousPort);
    }
  });
});

function restoreEnv(name: 'VELOG_LOCAL_PROXY' | 'PORT' | 'API_V3_HOST', value: string | undefined) {
  if (value == null) delete process.env[name];
  else process.env[name] = value;
}

test('replaces only the selected image URL and preserves its current alt text', () => {
  const { text } = insertImage('my alt', { from: 0, to: 6 }, 'blob:one');
  const markdown = '![other](blob:one-more)' + text;
  const edit = pastedImageEdit(markdown, 'blob:one', 'https://cdn/photo.png')!;
  expect(markdown.slice(0, edit.from) + edit.insert + markdown.slice(edit.to))
    .toBe('![other](blob:one-more)![my alt](https://cdn/photo.png)');
});

test('failed uploads restore selected text and preserve edits made during upload', () => {
  const selected = '내가 쓴 [링크](url)';
  const { text } = insertImage(selected, { from: 0, to: selected.length }, 'blob:temp', 'image');
  const restore = (markdown: string) => {
    const edit = pastedImageEdit(markdown, 'blob:temp', null, selected)!;
    return markdown.slice(0, edit.from) + edit.insert + markdown.slice(edit.to);
  };
  expect(restore('앞' + text + '뒤')).toBe('앞' + selected + '뒤');
  expect(restore('![수정한 문구](blob:temp)')).toBe('![수정한 문구]()');
});

test('prevents persistence during upload or while a blob URL remains', () => {
  expect(imagesUnresolved(1, '', null)).toBe(true);
  expect(imagesUnresolved(0, '![alt](blob:test)', null)).toBe(true);
  expect(imagesUnresolved(0, '', 'blob:preview')).toBe(true);
  expect(imagesUnresolved(0, '![alt](https://cdn/photo.png)', null)).toBe(false);
});
