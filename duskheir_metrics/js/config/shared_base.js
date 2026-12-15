/*
 * Team database shared with the FuentekiLab site (Firebase Realtime Database).
 * The dashboard reads the latest export shared by the team from <url>/<node>/ultimo and
 * <url>/<node>/versiones/<id>, the same layout the Jigsaw Jab page uses under "jigsaw".
 * An empty url turns the shared database off: each browser then keeps only its own versions.
 */
(function (root) {
  'use strict';
  root.DH.sharedBase = {
    url: 'https://fuentekiinternal-metrics-default-rtdb.firebaseio.com',
    node: 'duskheir',
  };
})(typeof window !== 'undefined' ? window : globalThis);
