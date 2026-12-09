'use client'

import { ColorPicker } from '@/components/ui/ColorPicker'
import { PanelCard, SliderRow, SwitchRow } from '@/components/editorChrome'
import { PanelGroup, SelectField } from '@/components/wallview/chrome'
import panelGroup from '@/components/wallview/chrome/PanelGroup.module.scss'
import styles from '@/components/wallview/RightPanel/RightPanel.module.scss'
import type { TLightbox } from '@/lib/lightbox'
import { PASSEPARTOUT_THICKNESS } from '@/lib/passepartoutThickness'
import type { TArtwork } from '@/types/artwork'

import { LightboxCard } from './LightboxCard'
import local from './PresentationSection.module.scss'

// Today's options and values; the labels in sentence case.
const FRAME_MATERIALS = [
  { label: 'Plastic', value: 'plastic' },
  { label: 'Light wood', value: 'wood-light' },
  { label: 'Medium wood', value: 'wood-medium' },
  { label: 'Dark wood', value: 'wood-dark' },
]

const FRAME_CORNERS = [
  { label: 'Mitered', value: 'mitered' },
  { label: 'Straight', value: 'straight' },
]

type PresentationSectionProps = {
  disabled?: boolean
  showSupport: boolean
  supportColor: string
  supportThickness?: { label: string; value: number }
  showFrame: boolean
  frameColor: string
  frameSize?: { label: string; value: number }
  frameThickness?: { label: string; value: number }
  frameMaterial?: string
  frameCornerStyle?: string
  frameTextureScale?: number
  frameTextureRotation?: number
  frameTextureRoughness?: number
  frameTextureNormalScale?: number
  showPassepartout: boolean
  passepartoutColor: string
  passepartoutSize?: { label: string; value: number }
  passepartoutThickness?: { label: string; value: number }
  showPaperBorder?: boolean
  paperBorderSize?: { label: string; value: number }
  hideShadow?: boolean
  /**
   * AR-183, images only: the Lightbox card first. While on, the four cards below show off and
   * can't be changed; their own values stay as they are, so turning it off restores them.
   */
  lightbox?: TLightbox
  onEdit: <K extends keyof TArtwork>(property: K, value: TArtwork[K]) => void
  /** Whether to show the "Hide shadow" checkbox (default: true) */
  showShadowControl?: boolean
}

const PresentationSection = ({
  disabled,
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
  lightbox,
  onEdit,
  showShadowControl = true,
}: PresentationSectionProps) => {
  // docs/lightbox: exclusive with Frame, Passepartout, Paper border and Support.
  const locked = lightbox?.showLightbox === true
  const lockedRow = locked ? local.lockedRow : undefined

  // wallview.md §3 "How it hangs" (designs/wall-view-panels.dc.html): one card per finish, its
  // switch first and its options inside while on, in the drawn order (Frame, Passepartout, Paper
  // border, Support; before: Support first). Every value, range and handler is today's. AR-183
  // put the Lightbox card first (images only).
  return (
    <PanelGroup title="How it hangs" disabled={disabled}>
      {lightbox && <LightboxCard lightbox={lightbox} onEdit={onEdit} disabled={disabled} />}
      {locked && (
        <p className={local.note}>
          A lightbox has its own box: frame, passepartout, paper border and support are off while it
          is on. Your settings for them are kept.
        </p>
      )}

      <PanelCard level="card">
        <div className={lockedRow}>
          <SwitchRow
            title="Frame"
            line="A picture frame, visible in the 3D room"
            checked={!locked && showFrame!}
            onChange={(e) => onEdit('showFrame', e.target.checked)}
            disabled={disabled || locked}
          />
        </div>
        {showFrame && !locked && (
          <>
            <div className={styles.grid2}>
              <SelectField<string>
                label="Material"
                options={FRAME_MATERIALS}
                value={frameMaterial ?? 'plastic'}
                onChange={(value) => onEdit('frameMaterial', value)}
                disabled={disabled}
              />
              <SelectField<string>
                label="Corner"
                options={FRAME_CORNERS}
                value={frameCornerStyle ?? 'mitered'}
                onChange={(value) => onEdit('frameCornerStyle', value)}
                disabled={disabled}
              />
            </div>
            {/* docs/artist-guide/labels.md (GU0): width and depth first, they change the work's look
                most; then the material's own settings. Values, ranges and handlers unchanged. */}
            <SliderRow
              label="Frame width"
              value={`${frameSize?.value ?? 3} cm`}
              sliderValue={frameSize?.value ?? 3}
              min={1}
              max={20}
              step={1}
              onChange={(v) =>
                onEdit('frameSize', {
                  label: String(v),
                  value: v,
                })
              }
              disabled={disabled}
            />
            <SliderRow
              label="Frame depth"
              value={`${frameThickness?.value ?? 2} cm`}
              sliderValue={frameThickness?.value ?? 2}
              min={1}
              max={20}
              step={1}
              onChange={(v) =>
                onEdit('frameThickness', {
                  label: String(v),
                  value: v,
                })
              }
              disabled={disabled}
            />
            {/* Plastic controls */}
            {(frameMaterial ?? 'plastic') === 'plastic' && (
              <>
                <ColorPicker
                  variant="inline"
                  name="Plastic color"
                  textColor={frameColor!}
                  onColorSelect={(value) => onEdit('frameColor', value)}
                  disabled={disabled}
                />
                <SliderRow
                  label="Finish"
                  value={(frameTextureRoughness ?? 0.6).toFixed(2)}
                  sliderValue={frameTextureRoughness ?? 0.6}
                  min={0}
                  max={1}
                  step={0.01}
                  onChange={(v) => onEdit('frameTextureRoughness', v)}
                  disabled={disabled}
                  ends={['Glossy', 'Matte']}
                />
              </>
            )}
            {/* Wood controls */}
            {frameMaterial?.startsWith('wood') && (
              <>
                {/* The wall view's group caption (PanelGroup's, as FloorInspector reuses it). */}
                <h4 className={`${panelGroup.title} ${local.textureCaption}`}>Wood texture</h4>
                <SwitchRow
                  title="Paint the wood"
                  checked={!!frameColor && frameColor !== '#ffffff'}
                  onChange={(e) => onEdit('frameColor', e.target.checked ? '#000000' : '#ffffff')}
                  disabled={disabled}
                />
                {frameColor && frameColor !== '#ffffff' && (
                  <ColorPicker
                    variant="inline"
                    name="Wood color"
                    textColor={frameColor}
                    onColorSelect={(value) => onEdit('frameColor', value)}
                    disabled={disabled}
                  />
                )}
                <SliderRow
                  label="Texture size"
                  value={(frameTextureScale ?? 2).toFixed(1)}
                  sliderValue={frameTextureScale ?? 2}
                  min={0.1}
                  max={8}
                  step={0.1}
                  onChange={(v) => onEdit('frameTextureScale', v)}
                  disabled={disabled}
                  ends={['Fine', 'Large']}
                />
                <SliderRow
                  label="Texture direction"
                  value={`${(frameTextureRotation ?? 0).toFixed(0)}°`}
                  sliderValue={frameTextureRotation ?? 0}
                  min={0}
                  max={360}
                  step={1}
                  onChange={(v) => onEdit('frameTextureRotation', v)}
                  disabled={disabled}
                />
                <SliderRow
                  label="Texture depth"
                  value={(frameTextureNormalScale ?? 0.5).toFixed(2)}
                  sliderValue={frameTextureNormalScale ?? 0.5}
                  min={0.1}
                  max={1}
                  step={0.01}
                  onChange={(v) => onEdit('frameTextureNormalScale', v)}
                  disabled={disabled}
                  ends={['Subtle', 'Deep']}
                />
                <SliderRow
                  label="Finish"
                  value={(frameTextureRoughness ?? 0.6).toFixed(2)}
                  sliderValue={frameTextureRoughness ?? 0.6}
                  min={0}
                  max={1}
                  step={0.01}
                  onChange={(v) => onEdit('frameTextureRoughness', v)}
                  disabled={disabled}
                  ends={['Glossy', 'Matte']}
                />
              </>
            )}
          </>
        )}
      </PanelCard>

      <PanelCard level="card">
        <div className={lockedRow}>
          <SwitchRow
            title="Passepartout"
            line="A mat border between artwork and frame"
            checked={!locked && showPassepartout!}
            onChange={(e) => onEdit('showPassepartout', e.target.checked)}
            disabled={disabled || locked}
          />
        </div>
        {showPassepartout && !locked && (
          <>
            <ColorPicker
              variant="inline"
              name="Passepartout color"
              textColor={passepartoutColor!}
              onColorSelect={(value) => onEdit('passepartoutColor', value)}
              disabled={disabled}
            />
            <SliderRow
              label="Mat width"
              value={`${passepartoutSize?.value ?? 3} cm`}
              sliderValue={passepartoutSize?.value ?? 3}
              min={1}
              max={20}
              step={1}
              onChange={(v) =>
                onEdit('passepartoutSize', {
                  label: String(v),
                  value: v,
                })
              }
              disabled={disabled}
            />
            <SliderRow
              label="Mat depth"
              value={`${(passepartoutThickness?.value ?? 1).toFixed(1)} cm`}
              sliderValue={passepartoutThickness?.value ?? 1}
              min={PASSEPARTOUT_THICKNESS.min}
              max={PASSEPARTOUT_THICKNESS.max}
              step={0.1}
              onChange={(v) =>
                onEdit('passepartoutThickness', {
                  label: String(v),
                  value: v,
                })
              }
              disabled={disabled}
            />
          </>
        )}
      </PanelCard>

      <PanelCard level="card">
        <div className={lockedRow}>
          <SwitchRow
            title="Paper border"
            line="A white margin around the print"
            checked={!locked && (showPaperBorder ?? false)}
            onChange={(e) => onEdit('showPaperBorder', e.target.checked)}
            disabled={disabled || locked}
          />
        </div>
        {showPaperBorder && !locked && (
          <SliderRow
            label="Border width"
            value={`${paperBorderSize?.value ?? 0} cm`}
            sliderValue={paperBorderSize?.value ?? 0}
            min={0}
            max={10}
            step={1}
            onChange={(v) =>
              onEdit('paperBorderSize', {
                label: String(v),
                value: v,
              })
            }
            disabled={disabled}
          />
        )}
      </PanelCard>

      <PanelCard level="card">
        <div className={lockedRow}>
          <SwitchRow
            title="Support"
            line="Canvas or panel depth behind the work"
            checked={!locked && showSupport!}
            onChange={(e) => onEdit('showSupport', e.target.checked)}
            disabled={disabled || locked}
          />
        </div>
        {showSupport && !locked && (
          <>
            <ColorPicker
              variant="inline"
              name="Support color"
              textColor={supportColor!}
              onColorSelect={(value) => onEdit('supportColor', value)}
              disabled={disabled}
            />
            <SliderRow
              label="Depth from the wall"
              value={`${(supportThickness?.value ?? 2).toFixed(1)} cm`}
              sliderValue={supportThickness?.value ?? 2}
              min={0}
              max={10}
              step={0.1}
              onChange={(v) =>
                onEdit('supportThickness', {
                  label: String(v),
                  value: v,
                })
              }
              disabled={disabled}
            />
          </>
        )}
      </PanelCard>

      {showShadowControl && (
        <PanelCard level="card">
          <SwitchRow
            title="Hide shadow"
            line="No drop shadow behind it in 3D"
            checked={hideShadow ?? false}
            onChange={(e) => onEdit('hideShadow', e.target.checked)}
            disabled={disabled}
          />
        </PanelCard>
      )}
    </PanelGroup>
  )
}

export default PresentationSection
