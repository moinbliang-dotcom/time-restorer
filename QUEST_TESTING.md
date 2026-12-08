# Quest native hand-tracking preview

This local build adds an **Enter Quest VR** button. It requests a WebXR `immersive-vr` session with `hand-tracking` required. The headset's native joint poses drive the existing mechanical hand geometry, pinch detection, and wrist rotation. The restoration scene is a floating board in VR; the ruins themselves remain the game's existing images.

## Run on a headset

1. Host this directory on an HTTPS origin, including `quest-xr.js`, `quest-game.js`, and `mechanical-hands-3d.js` alongside `index.html` and its existing assets. A Mac file URL or a plain HTTP LAN address is not a headset test URL.
2. Open that HTTPS URL in the Quest's browser. Enable hand tracking on the headset and put down the controllers.
3. Select **Enter Quest VR** and accept the immersive-session prompt. The game requires native hand input rather than substituting controllers when it is unavailable.
4. Hold both hands in view and open the fingers once. Point at a stone, pinch thumb and index together to grab it, turn the wrist to rotate it, and open the pinch over its matching target.
5. Point and pinch to use the on-board **Sites**, **Recenter**, and **Exit VR** buttons. Use Recenter while looking straight ahead if the board is misplaced.

The existing published Time Restorer URL is unchanged until these files are deployed. This preview has not yet been verified on physical Quest hardware.

## Headset acceptance checks

| Check | Expected result |
| --- | --- |
| Move each physical hand separately, then cross them | Left and right models keep their physical identity |
| Pinch a stone and move the pointing ray | The grabbed stone follows; a held pinch does not activate other UI |
| Turn the wrist across 180 degrees | Rotation stays continuous |
| Release over an aligned target | Existing placement rules accept the stone |
| Hide a hand while holding a stone | Tracking loss cancels the grab instead of placing it |
| End VR and enter again | Webcam inference remains stopped in VR; the page and VR entry recover |
| Open a story introduction or photograph | Its text and available buttons appear on the floating board |

## Local checks

Run `node --test tests/*.test.js`. Tests cover the existing webcam controls and mechanical model, native joint sampling, hand identity, pinch hysteresis, tracking loss, board targeting, wrist rotation, permission failure, VR lifecycle recovery, and the game-input bridge. Stereo WebGL shaders have also been compiled and drawn successfully in desktop Chrome. These checks do not replace the headset acceptance checks above.

Implementation references: [Meta WebXR Hands](https://developers.meta.com/vr/documentation/web/webxr-hands/) and the [WebXR Hand Input specification](https://www.w3.org/TR/webxr-hand-input-1/).
