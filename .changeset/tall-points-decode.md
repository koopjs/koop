---
'@koopjs/featureserver': patch
---

Fix Z coordinates in PBF responses: quantize them, declare them in the header, and only send them when the layer has Z and the request sets `returnZ=true`.
