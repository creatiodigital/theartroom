// Encodes a recorded clip's frames into a small silent H.264 MP4 with macOS's own encoder
// (AVFoundation), so recording needs nothing but Xcode on the Mac. Called by
// scripts/guide/clip.ts, which compiles it once into test-results/guide/bin/.
//
//   encode-clip <frames.txt> <out.mp4> <width> <height> <fps> <bitsPerSecond>
//
// frames.txt: one JPEG path per output frame, in order (a path repeats while the screen holds
// still), so the MP4 has a constant frame rate and loops cleanly.

import AVFoundation
import CoreGraphics
import Foundation
import ImageIO

func fail(_ message: String) -> Never {
  FileHandle.standardError.write("encode-clip: \(message)\n".data(using: .utf8)!)
  exit(1)
}

let args = CommandLine.arguments
guard args.count == 7, let width = Int(args[3]), let height = Int(args[4]),
  let fps = Int32(args[5]), let bitRate = Int(args[6])
else { fail("usage: encode-clip <frames.txt> <out.mp4> <width> <height> <fps> <bitsPerSecond>") }

guard let list = try? String(contentsOfFile: args[1], encoding: .utf8) else {
  fail("cannot read \(args[1])")
}
let frames = list.split(separator: "\n").map(String.init).filter { !$0.isEmpty }
if frames.isEmpty { fail("no frames") }

let outURL = URL(fileURLWithPath: args[2])
try? FileManager.default.removeItem(at: outURL)
guard let writer = try? AVAssetWriter(outputURL: outURL, fileType: .mp4) else {
  fail("cannot write \(args[2])")
}
writer.shouldOptimizeForNetworkUse = true

let input = AVAssetWriterInput(
  mediaType: .video,
  outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: width,
    AVVideoHeightKey: height,
    // Tagged as HD video, so every browser shows the screen's colors the same way.
    AVVideoColorPropertiesKey: [
      AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
      AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
      AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
    ],
    AVVideoCompressionPropertiesKey: [
      AVVideoAverageBitRateKey: bitRate,
      AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
      AVVideoExpectedSourceFrameRateKey: fps,
      AVVideoMaxKeyFrameIntervalKey: Int(fps) * 2,
    ],
  ])
input.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(
  assetWriterInput: input,
  sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: width,
    kCVPixelBufferHeightKey as String: height,
  ])
writer.add(input)
if !writer.startWriting() { fail("cannot start: \(writer.error?.localizedDescription ?? "?")") }
writer.startSession(atSourceTime: .zero)

/// A frame drawn into a pixel buffer at the clip's size (high-quality scaling).
func pixelBuffer(for path: String) -> CVPixelBuffer {
  guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
    let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
  else { fail("cannot read \(path)") }
  guard let pool = adaptor.pixelBufferPool else { fail("no pixel buffer pool") }
  var buffer: CVPixelBuffer?
  CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer)
  guard let pixels = buffer else { fail("no pixel buffer") }
  CVPixelBufferLockBaseAddress(pixels, [])
  defer { CVPixelBufferUnlockBaseAddress(pixels, []) }
  guard
    let context = CGContext(
      data: CVPixelBufferGetBaseAddress(pixels), width: width, height: height,
      bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(pixels),
      space: CGColorSpace(name: CGColorSpace.sRGB)!,
      bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue
        | CGBitmapInfo.byteOrder32Little.rawValue)
  else { fail("no drawing context") }
  context.interpolationQuality = .high
  context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
  return pixels
}

var lastPath = ""
var lastBuffer: CVPixelBuffer?
for (index, path) in frames.enumerated() {
  if path != lastPath {
    lastBuffer = pixelBuffer(for: path)
    lastPath = path
  }
  while !input.isReadyForMoreMediaData { usleep(2_000) }
  if !adaptor.append(lastBuffer!, withPresentationTime: CMTime(value: Int64(index), timescale: fps)) {
    fail("cannot add frame \(index): \(writer.error?.localizedDescription ?? "?")")
  }
}
input.markAsFinished()
writer.endSession(atSourceTime: CMTime(value: Int64(frames.count), timescale: fps))

let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
if writer.status != .completed { fail("not written: \(writer.error?.localizedDescription ?? "?")") }
print("encode-clip: \(frames.count) frames, \(String(format: "%.1f", Double(frames.count) / Double(fps))) s")
