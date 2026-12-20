package com.chad.app

import android.graphics.Bitmap
import android.media.Image as MediaImage
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import java.io.File
import java.nio.ByteBuffer

private fun rgbToY(r: Int, g: Int, b: Int): Int = ((66 * r + 129 * g + 25 * b + 128) shr 8) + 16
private fun rgbToU(r: Int, g: Int, b: Int): Int = ((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128
private fun rgbToV(r: Int, g: Int, b: Int): Int = ((112 * r - 94 * g - 18 * b + 128) shr 8) + 128

private fun fillPlanarYuv(buf: ByteBuffer, bmp: Bitmap, width: Int, height: Int) {
    val pixels = IntArray(width * height)
    bmp.getPixels(pixels, 0, width, 0, 0, width, height)
    buf.clear()
    for (p in pixels) {
        buf.put(rgbToY((p shr 16) and 0xFF, (p shr 8) and 0xFF, p and 0xFF).toByte())
    }
    for (row in 0 until height / 2) {
        for (col in 0 until width / 2) {
            val idx = (row * 2) * width + (col * 2)
            val p = pixels[idx]
            buf.put(rgbToU((p shr 16) and 0xFF, (p shr 8) and 0xFF, p and 0xFF).toByte())
        }
    }
    for (row in 0 until height / 2) {
        for (col in 0 until width / 2) {
            val idx = (row * 2) * width + (col * 2)
            val p = pixels[idx]
            buf.put(rgbToV((p shr 16) and 0xFF, (p shr 8) and 0xFF, p and 0xFF).toByte())
        }
    }
}

private fun fillSemiPlanarYuv(buf: ByteBuffer, bmp: Bitmap, width: Int, height: Int) {
    val pixels = IntArray(width * height)
    bmp.getPixels(pixels, 0, width, 0, 0, width, height)
    buf.clear()
    for (p in pixels) {
        buf.put(rgbToY((p shr 16) and 0xFF, (p shr 8) and 0xFF, p and 0xFF).toByte())
    }
    for (row in 0 until height / 2) {
        for (col in 0 until width / 2) {
            val idx = (row * 2) * width + (col * 2)
            val p = pixels[idx]
            val r = (p shr 16) and 0xFF
            val g = (p shr 8) and 0xFF
            val b = p and 0xFF
            buf.put(rgbToU(r, g, b).toByte())
            buf.put(rgbToV(r, g, b).toByte())
        }
    }
}

private fun fillImageYuv(image: MediaImage, bmp: Bitmap, width: Int, height: Int) {
    val pixels = IntArray(width * height)
    bmp.getPixels(pixels, 0, width, 0, 0, width, height)

    val yPlane = image.planes[0]
    val uPlane = image.planes[1]
    val vPlane = image.planes[2]

    val yBuf = yPlane.buffer
    val uBuf = uPlane.buffer
    val vBuf = vPlane.buffer

    val yRowStride = yPlane.rowStride
    val yPixelStride = yPlane.pixelStride
    val uRowStride = uPlane.rowStride
    val uPixelStride = uPlane.pixelStride
    val vRowStride = vPlane.rowStride
    val vPixelStride = vPlane.pixelStride

    for (row in 0 until height) {
        val base = row * width
        for (col in 0 until width) {
            val p = pixels[base + col]
            val y = rgbToY((p shr 16) and 0xFF, (p shr 8) and 0xFF, p and 0xFF)
            yBuf.put(row * yRowStride + col * yPixelStride, y.toByte())
        }
    }

    for (row in 0 until height / 2) {
        for (col in 0 until width / 2) {
            val idx = (row * 2) * width + (col * 2)
            val p = pixels[idx]
            val r = (p shr 16) and 0xFF
            val g = (p shr 8) and 0xFF
            val b = p and 0xFF
            val u = rgbToU(r, g, b)
            val v = rgbToV(r, g, b)
            uBuf.put(row * uRowStride + col * uPixelStride, u.toByte())
            vBuf.put(row * vRowStride + col * vPixelStride, v.toByte())
        }
    }
}

 fun encodeFramesToMp4(
    frames: List<Bitmap>,
    outFile: File,
    fps: Int = 15,
    secondsPerFrame: Int = 1
): File? {
    if (frames.isEmpty()) return null
    var codec: MediaCodec? = null
    var muxer: MediaMuxer? = null

    return try {
        val first = frames.first()
        val maxSide = 480
        val scale = minOf(maxSide.toFloat() / first.width, maxSide.toFloat() / first.height, 1f)
        var width = (first.width * scale).toInt().coerceAtLeast(2)
        var height = (first.height * scale).toInt().coerceAtLeast(2)
        width -= width % 2
        height -= height % 2
        if (width < 2 || height < 2) return null

        val scaledFrames = frames.map { bmp ->
            if (bmp.width == width && bmp.height == height) bmp
            else Bitmap.createScaledBitmap(bmp, width, height, true)
        }

        val encoder = MediaCodec.createEncoderByType("video/avc")
        codec = encoder

        val caps = encoder.codecInfo.getCapabilitiesForType("video/avc")
        val colorFormats = caps.colorFormats.toList()
        val colorFormat = when {
            colorFormats.contains(MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Planar) ->
                MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Planar
            colorFormats.contains(MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420SemiPlanar) ->
                MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420SemiPlanar
            else -> MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible
        }

        val format = MediaFormat.createVideoFormat("video/avc", width, height).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, colorFormat)
            setInteger(MediaFormat.KEY_BIT_RATE, 1_500_000)
            setInteger(MediaFormat.KEY_FRAME_RATE, fps)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
        }

        encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        val mux = MediaMuxer(outFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        muxer = mux
        encoder.start()

        val bufferInfo = MediaCodec.BufferInfo()
        var trackIndex = -1
        var muxerStarted = false
        val yuvSize = width * height * 3 / 2
        val totalFrames = scaledFrames.size * fps * secondsPerFrame
        var frameIndex = 0

        fun drainAvailable() {
            while (true) {
                val outIndex = encoder.dequeueOutputBuffer(bufferInfo, 0)
                if (outIndex == MediaCodec.INFO_TRY_AGAIN_LATER) {
                    return
                } else if (outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    if (!muxerStarted) {
                        trackIndex = mux.addTrack(encoder.outputFormat)
                        mux.start()
                        muxerStarted = true
                    }
                } else if (outIndex >= 0) {
                    val outBuf = encoder.getOutputBuffer(outIndex)
                    if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) {
                        bufferInfo.size = 0
                    }
                    if (bufferInfo.size > 0 && outBuf != null && muxerStarted) {
                        outBuf.position(bufferInfo.offset)
                        outBuf.limit(bufferInfo.offset + bufferInfo.size)
                        mux.writeSampleData(trackIndex, outBuf, bufferInfo)
                    }
                    encoder.releaseOutputBuffer(outIndex, false)
                } else {
                    return
                }
            }
        }

        while (frameIndex < totalFrames) {
            val bmp = scaledFrames[frameIndex / (fps * secondsPerFrame)]
            var inIndex = encoder.dequeueInputBuffer(10000)
            while (inIndex < 0) {
                drainAvailable()
                inIndex = encoder.dequeueInputBuffer(10000)
            }

            val ptsUs = (frameIndex.toLong() * 1_000_000L) / fps

            if (colorFormat == MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible) {
                val image = encoder.getInputImage(inIndex)
                if (image != null) {
                    fillImageYuv(image, bmp, width, height)
                } else {
                    val buf = encoder.getInputBuffer(inIndex)!!
                    buf.clear()
                    fillPlanarYuv(buf, bmp, width, height)
                }
            } else {
                val buf = encoder.getInputBuffer(inIndex)!!
                buf.clear()
                if (colorFormat == MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Planar) {
                    fillPlanarYuv(buf, bmp, width, height)
                } else {
                    fillSemiPlanarYuv(buf, bmp, width, height)
                }
            }

            encoder.queueInputBuffer(inIndex, 0, yuvSize, ptsUs, 0)
            frameIndex++
            drainAvailable()
        }

        var inIndex = encoder.dequeueInputBuffer(10000)
        while (inIndex < 0) {
            drainAvailable()
            inIndex = encoder.dequeueInputBuffer(10000)
        }
        val eosPts = (totalFrames.toLong() * 1_000_000L) / fps
        encoder.queueInputBuffer(inIndex, 0, 0, eosPts, MediaCodec.BUFFER_FLAG_END_OF_STREAM)

        var done = false
        while (!done) {
            val outIndex = encoder.dequeueOutputBuffer(bufferInfo, 10000)
            if (outIndex == MediaCodec.INFO_TRY_AGAIN_LATER) {
                continue
            } else if (outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                if (!muxerStarted) {
                    trackIndex = mux.addTrack(encoder.outputFormat)
                    mux.start()
                    muxerStarted = true
                }
            } else if (outIndex >= 0) {
                val outBuf = encoder.getOutputBuffer(outIndex)
                if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) {
                    bufferInfo.size = 0
                }
                if (bufferInfo.size > 0 && outBuf != null && muxerStarted) {
                    outBuf.position(bufferInfo.offset)
                    outBuf.limit(bufferInfo.offset + bufferInfo.size)
                    mux.writeSampleData(trackIndex, outBuf, bufferInfo)
                }
                encoder.releaseOutputBuffer(outIndex, false)
                if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) done = true
            }
        }

        encoder.stop()
        encoder.release()
        codec = null
        if (muxerStarted) mux.stop()
        mux.release()
        muxer = null
        outFile
    } catch (e: Exception) {
        try { codec?.stop() } catch (ex: Exception) {}
        try { codec?.release() } catch (ex: Exception) {}
        try { muxer?.stop() } catch (ex: Exception) {}
        try { muxer?.release() } catch (ex: Exception) {}
        try { if (outFile.exists()) outFile.delete() } catch (ex: Exception) {}
        null
    }
}
