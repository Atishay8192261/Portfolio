An API default matters the moment a client copies it. In oMLX, the status endpoint and the generation engine chose output limits separately. A client could read the advertised number and send it back as an override, changing how the model ran.

## One model, two limits

`max_tokens` caps how many chunks of text a model can generate. GLM-OCR, which reads text from images, used a **4,096-token cap** by default. The status endpoint reported **32,768**. The maintainer pointed out that `omlx launch` copies that value into client configs, where it becomes an explicit limit. [Maintainer review](https://github.com/jundot/omlx/pull/5870#pullrequestreview-6163699630)

![GLM-OCR before the patch: GET model status reported 32,768 tokens from the server fallback, while generation used the 4,096-token OCR default. After the patch, both use the shared rule and return 4,096 tokens without an override.](/diagrams/omlx/routes.png)

## One rule for both paths

Both paths now call `_resolve_max_tokens`. Status passes no request override, so it reports what generation would use by default. A saved profile can still set its own cap. [Merged pull request](https://github.com/jundot/omlx/pull/5870)

![Limit resolution, highest priority first: explicit request override, saved model or profile, OCR default, server fallback. The short profile wins at step two and returns 1,024 tokens.](/diagrams/omlx/order.png)

## Test what the client reads

I reproduced the mismatch through `GET /v1/models/status`. The regression test reads back the plain model and its saved profile from the same response. This is the assertion from the test. [See the HTTP test](https://github.com/jundot/omlx/blob/1989a5cc355f77700f2f089f9f2e609752566b91/tests/test_server.py#L487-L493)

```python
assert limits == {"glm-ocr": 4096, "glm-ocr:short": 1024}
```

> **Result.** GLM-OCR reports 4,096 tokens and the saved profile keeps its 1,024-token override. The focused suites passed 258 tests on my M5. [Validation details](https://github.com/jundot/omlx/pull/5870)
