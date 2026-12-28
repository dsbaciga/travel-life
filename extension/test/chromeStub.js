// A small stand-in for the parts of `chrome.*` the extension uses.

function event() {
  const listeners = [];
  return {
    addListener: (listener) => listeners.push(listener),
    dispatch: (...args) => listeners.map((listener) => listener(...args)),
  };
}

export function chromeStub(initial = {}) {
  let data = structuredClone(initial);
  const menus = new Map();
  const badge = { text: '', title: '', color: '' };
  const onChanged = event();

  const changed = (keys) => {
    // Chrome reports changes after the write resolves.
    queueMicrotask(() => onChanged.dispatch(Object.fromEntries(keys.map((key) => [key, {}]))));
  };

  const chrome = {
    storage: {
      local: {
        onChanged,
        async get(keys) {
          return structuredClone(Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])));
        },
        async set(patch) {
          data = { ...data, ...structuredClone(patch) };
          changed(Object.keys(patch));
        },
        async remove(keys) {
          for (const key of keys) delete data[key];
          changed(keys);
        },
      },
    },
    action: {
      async setBadgeText({ text }) {
        badge.text = text;
      },
      async setTitle({ title }) {
        badge.title = title;
      },
      async setBadgeBackgroundColor({ color }) {
        badge.color = color;
      },
      async setBadgeTextColor() {},
    },
    contextMenus: {
      onClicked: event(),
      async removeAll() {
        menus.clear();
      },
      create(menu) {
        menus.set(menu.id, { ...menu });
      },
      async update(id, patch) {
        Object.assign(menus.get(id) ?? {}, patch);
      },
    },
    commands: { onCommand: event() },
    permissions: { contains: async () => true },
    runtime: { id: 'self', onMessage: event(), onInstalled: event(), onStartup: event() },
  };

  return { chrome, menus, badge, data: () => structuredClone(data) };
}

export async function until(check, what = 'condition') {
  for (let i = 0; i < 200; i += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`Timed out waiting for ${what}`);
}
