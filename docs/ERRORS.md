# Error reports

The phone keeps a local log of `window.onerror` and `unhandledrejection` in `localStorage` (`simplelift_errors`, 40 entries). Settings shows the newest ones and can export or clear the log. Nothing is sent to a third party.

Since v44 nothing is uploaded: `Errors.upload` is `false`, so the client does not call `/errors` (the route was never implemented, and the Play Data safety form says crash logs are not collected). If the route is built, set `Errors.upload = true`, declare "Crash logs" in Play Data safety, add it to the privacy policy, and restore the Settings hint. The contract below is kept for that case: with upload on, `API_URL` set and the user signed in (`Sync.on()`), each new entry is POSTed to the account API.

## `POST /errors`

Auth: `Authorization: Bearer <phone token>` (the same token as `/data`).

No auth, an empty `API_URL`, or a signed-out phone: the client does not call this route.

```json
{
  "errors": [
    {
      "t": 1730000000000,
      "kind": "error",
      "msg": "Something failed",
      "src": "app-boot.js",
      "line": 12,
      "col": 4,
      "stack": "Error: Something failed\n    at ...",
      "v": "40"
    }
  ]
}
```

`kind` is `error` or `rejection`. `msg` and `stack` are clipped and any `Bearer …` text is replaced before they are stored or sent. The body does not include the token, the email, or the workout blob.

Suggested response: `204` or `{ "ok": true }`. A failure is ignored on the phone; the entry stays in the local log. Rate-limit per user. Do not store the `Authorization` header.
