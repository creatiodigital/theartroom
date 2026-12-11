'use client'

import { useSelector } from 'react-redux'

import { SliderRow, SwitchRow } from '@/components/editorChrome'
import { NumberField, PanelGroup, SelectField } from '@/components/wallview/chrome'
import { useArtworkDetails } from '@/components/wallview/RightPanel/hooks/useArtworkDetails'
import { useArtworkVideoHandlers } from '@/components/wallview/RightPanel/hooks/useArtworkVideoHandlers'
import PresentationSection from '@/components/wallview/RightPanel/PresentationSection/PresentationSection'
import { PLAYS_WITHIN_MIN_M, playsWithinMeters } from '@/lib/videoPlaysWithin'
import type { RootState } from '@/redux/store'

// Today's values; the labels in sentence case.
const playModeOptions = [
  { label: 'Play on proximity', value: 'proximity' },
  { label: 'Always play', value: 'always' },
  { label: 'Play on click', value: 'click' },
]

const ArtisticVideoPanel = ({ disabled }: { disabled?: boolean }) => {
  const currentArtworkId = useSelector((state: RootState) => state.wallView.currentArtworkId)

  const {
    videoPlayMode,
    videoLoop,
    videoVolume,
    videoProximityDistance,
    soundSpatial,
    soundDistance,
    // Presentation
    showSupport,
    supportColor,
    supportThickness,
    showFrame,
    frameColor,
    frameSize,
    frameThickness,
    frameMaterial,
    frameCornerStyle,
    frameTextureScale,
    frameTextureRotation,
    frameTextureRoughness,
    frameTextureNormalScale,
    showPassepartout,
    passepartoutColor,
    passepartoutSize,
    passepartoutThickness,
    showPaperBorder,
    paperBorderSize,
    hideShadow,
  } = useArtworkDetails(currentArtworkId!)

  const { handleEditVideo } = useArtworkVideoHandlers(currentArtworkId!)

  return (
    <>
      <PresentationSection
        disabled={disabled}
        showSupport={showSupport!}
        supportColor={supportColor!}
        supportThickness={supportThickness}
        showFrame={showFrame!}
        frameColor={frameColor!}
        frameSize={frameSize}
        frameThickness={frameThickness}
        frameMaterial={frameMaterial}
        frameCornerStyle={frameCornerStyle}
        frameTextureScale={frameTextureScale}
        frameTextureRotation={frameTextureRotation}
        frameTextureRoughness={frameTextureRoughness}
        frameTextureNormalScale={frameTextureNormalScale}
        showPassepartout={showPassepartout!}
        passepartoutColor={passepartoutColor!}
        passepartoutSize={passepartoutSize}
        passepartoutThickness={passepartoutThickness}
        // Q146 (f): read back what the switch saves (the 2D wall draws it on a video with a poster;
        // the 3D room draws no video paper border, Q154).
        showPaperBorder={showPaperBorder}
        paperBorderSize={paperBorderSize}
        hideShadow={hideShadow}
        onEdit={handleEditVideo}
      />

      <PanelGroup title="Video properties" disabled={disabled}>
        <SelectField<string>
          label="Play mode"
          options={playModeOptions}
          value={videoPlayMode}
          onChange={(val) =>
            handleEditVideo('videoPlayMode', val as 'proximity' | 'always' | 'click')
          }
        />

        <SwitchRow
          title="Loop"
          checked={videoLoop ?? true}
          onChange={(e) => handleEditVideo('videoLoop', e.target.checked)}
        />

        <SliderRow
          label="Volume"
          value={`${Math.round((videoVolume ?? 1) * 100)}%`}
          sliderValue={videoVolume ?? 1}
          min={0}
          max={1}
          step={0.01}
          onChange={(v) => handleEditVideo('videoVolume', v)}
          disabled={disabled}
        />

        {/* Plays within (GU0, was "Proximity distance"): the video plays while the visitor is
            closer than this — only shown in proximity mode. It shows what the room uses (Q-G15):
            never under 400 cm, a smaller saved value reads 400, and a smaller one typed is kept
            at 400. */}
        {videoPlayMode === 'proximity' && (
          <NumberField
            label="Plays within"
            suffix="cm"
            value={Math.round(playsWithinMeters(videoProximityDistance) * 100)}
            min={PLAYS_WITHIN_MIN_M * 100}
            max={5000}
            onChange={(e) =>
              handleEditVideo(
                'videoProximityDistance',
                playsWithinMeters(Number(e.target.value) / 100),
              )
            }
          />
        )}

        <SwitchRow
          title="Spatial sound"
          checked={soundSpatial ?? true}
          onChange={(e) => handleEditVideo('soundSpatial', e.target.checked)}
        />

        {/* Heard from (GU0, was "Sound distance") — only visible when spatial is on */}
        {soundSpatial && (
          <NumberField
            label="Heard from"
            suffix="cm"
            value={Math.round((soundDistance ?? 5) * 100)}
            min={100}
            max={5000}
            onChange={(e) => handleEditVideo('soundDistance', Number(e.target.value) / 100)}
          />
        )}
      </PanelGroup>
    </>
  )
}

export default ArtisticVideoPanel
