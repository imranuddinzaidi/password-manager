declare namespace chrome {
  namespace runtime {
    interface MessageSender {
      id?: string;
      url?: string;
      frameId?: number;
      tab?: { id?: number; url?: string };
    }
    const id: string;
    function sendMessage(message: unknown): Promise<unknown>;
    const onMessage: {
      addListener(callback: (message: unknown, sender: MessageSender, sendResponse: (response: unknown) => void) => boolean | void): void;
    };
    function getURL(path: string): string;
    function getManifest(): { oauth2?: { client_id: string; scopes: string[] } };
  }
  namespace tabs {
    interface Tab { id?: number; url?: string; }
    function query(queryInfo: { active: boolean; currentWindow: boolean }): Promise<Tab[]>;
    function sendMessage(tabId: number, message: unknown, options?: { frameId?: number }): Promise<unknown>;
  }
  namespace storage {
    namespace local {
      function get(keys?: string | string[] | Record<string, unknown>): Promise<Record<string, unknown>>;
      function set(items: Record<string, unknown>): Promise<void>;
    }
  }
  namespace alarms {
    function create(name: string, alarmInfo: { delayInMinutes?: number }): Promise<void>;
    function clear(name: string): Promise<boolean>;
    const onAlarm: { addListener(callback: (alarm: { name: string }) => void): void };
  }
  namespace identity {
    function getAuthToken(details: { interactive: boolean; scopes?: string[] }): Promise<string>;
    function removeCachedAuthToken(details: { token: string }): Promise<void>;
  }
}
