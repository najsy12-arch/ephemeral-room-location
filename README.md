# Ephemeral Room Location

A local reference policy for showing opted-in, short-lived location markers in one room. No GPS collection, browser APIs, background service, map assets, accounts, database, analytics or external requests are included.

```js
import { createRoomLocationPolicy } from "./index.mjs";

let now = 1000; // Synthetic example clock.
const room = createRoomLocationPolicy({ ttlMs: 30000, clock: () => now });
room.join("synthetic-a");
room.join("synthetic-b");
room.setConsent("synthetic-a", { share: true });
room.setConsent("synthetic-b", { view: true });
now += 1;
room.publish("synthetic-a", { lat: 0.123456, lng: 1.654321, sampledAt: now });
const markers = room.view("synthetic-b"); // Short-lived, rounded positions.
```

- Start with sharing and viewing separately disabled. A non-member or non-consenting viewer gets `null`; a consenting viewer with no active markers gets `[]`.
- Keep only the latest marker per sharing member. Coordinates are rounded (3 decimal places by default), but rounding is **not anonymization**.
- Only samples captured after current share consent are accepted. Markers expire based on sample age, not arrival time. Expired data is evicted on use or by explicitly calling `sweep()`. To ensure physical eviction while the instance is idle, the caller must schedule a sweep or call `close()` on room end. There are no timers in this package.
- Delete a marker on share withdrawal or member removal. Closing the room clears all markers and disables the instance. A result already delivered to another device cannot be recalled: the caller must update its UI on expiry, consent changes or room exit.
- This is not a production authorization layer on its own. Only a trusted server or authoritative adapter should validate membership and apply join/leave/consent, derive user IDs from authenticated connections, and establish sample time in a trusted time domain. Never accept an arbitrary room member ID or consent mutation supplied by the client. Enforce equivalent authorization on reads and delivery, and do not persist or log raw coordinates.

Run `npm test` (Node 20+). The examples and tests use synthetic coordinates only.

## 한국어

같은 방에서 명시적으로 동의한 사람끼리만 짧게 유지되는 위치 표시를 다루는 메모리 모듈이에요. GPS 수집이나 서버 전송은 없어요. 실제 서비스에서는 인증과 방 멤버십 검증, 만료에 따른 화면 갱신을 서버와 앱에서 별도로 적용해야 해요.

Source preview. No redistribution license has been selected.
