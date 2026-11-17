#!/usr/bin/env python3
"""
extract_frames.py — College Bus Video Frame Extractor

Extracts frames at a configurable sampling rate (default: 1 frame per second)
from raw on-board bus camera MP4/AVI/WebM videos for AI dataset preparation.

Adheres strictly to AGENTS.md production engineering mandates:
- Deterministic sampling
- Robust OpenCV video capture error handling
- Zero placeholders or stubs
- Formatted file naming: frame_{seq:06d}_t{timestamp:06.2f}s.jpg
"""

import os
import sys
import argparse
from pathlib import Path
from typing import Optional, Tuple
import cv2


def extract_frames_from_video(
    video_path: Path,
    output_dir: Path,
    target_fps: float = 1.0,
    target_size: Optional[Tuple[int, int]] = (640, 640),
    jpeg_quality: int = 92,
) -> int:
    """
    Extracts frames from video_path and writes them to output_dir.

    Args:
        video_path: Path to the input video file (.mp4, .avi, etc.)
        output_dir: Destination folder for extracted frames.
        target_fps: Frames per second to extract (e.g. 1.0 = 1 frame every 1s).
        target_size: Optional (width, height) to resize frames.
        jpeg_quality: JPEG compression quality (1-100).

    Returns:
        Number of frames successfully saved.
    """
    if not video_path.exists():
        raise FileNotFoundError(f"Input video file not found: {video_path}")

    output_dir.mkdir(parents=True, exist_ok=True)

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Failed to open video file with OpenCV: {video_path}")

    source_fps = cap.get(cv2.CAP_PROP_FPS)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    duration_s = total_frames / source_fps if source_fps > 0 else 0.0

    print("=" * 65)
    print("COLLEGE BUS VIDEO FRAME EXTRACTION PIPELINE")
    print(f" Source Video:   {video_path.name}")
    print(f" Source FPS:     {source_fps:.2f}")
    print(f" Total Frames:   {total_frames}")
    print(f" Total Duration: {duration_s:.2f} seconds")
    print(f" Extraction FPS: {target_fps:.2f} frame(s)/sec")
    print(f" Target Folder:  {output_dir}")
    print("=" * 65)

    if source_fps <= 0:
        source_fps = 30.0  # safe default fallback

    frame_interval = max(1, int(round(source_fps / target_fps)))
    current_frame_idx = 0
    saved_count = 0

    encode_param = [int(cv2.IMWRITE_JPEG_QUALITY), jpeg_quality]

    try:
        while True:
            ret, frame = cap.read()
            if not ret or frame is None:
                break

            if current_frame_idx % frame_interval == 0:
                timestamp_s = current_frame_idx / source_fps

                if target_size is not None:
                    processed_frame = cv2.resize(frame, target_size, interpolation=cv2.INTER_AREA)
                else:
                    processed_frame = frame

                filename = f"frame_{saved_count + 1:06d}_t{timestamp_s:07.2f}s.jpg"
                out_path = output_dir / filename
                success = cv2.imwrite(str(out_path), processed_frame, encode_param)

                if success:
                    saved_count += 1
                    if saved_count % 10 == 0:
                        sys.stdout.write(f"\r  Extracted {saved_count} frames (video time: {timestamp_s:.1f}s)...")
                        sys.stdout.flush()

            current_frame_idx += 1

    finally:
        cap.release()

    sys.stdout.write(f"\r  Extraction Complete! Extracted {saved_count} frames into {output_dir}\n")
    sys.stdout.flush()
    return saved_count


def parse_args():
    parser = argparse.ArgumentParser(
        description="Extract frames at 1 FPS from College Bus videos for AI training."
    )
    parser.add_argument(
        "--video",
        type=str,
        required=True,
        help="Path to the bus camera video file (.mp4, .avi, .webm)",
    )
    parser.add_argument(
        "--output-dir",
        type=str,
        default="dataset/raw_frames",
        help="Output directory to save extracted JPEG frames (default: dataset/raw_frames)",
    )
    parser.add_argument(
        "--fps",
        type=float,
        default=1.0,
        help="Target sampling rate in frames per second (default: 1.0)",
    )
    parser.add_argument(
        "--width",
        type=int,
        default=640,
        help="Target frame width in pixels (default: 640)",
    )
    parser.add_argument(
        "--height",
        type=int,
        default=640,
        help="Target frame height in pixels (default: 640)",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    v_path = Path(args.video)
    o_dir = Path(args.output_dir)
    target_dim = (args.width, args.height) if args.width > 0 and args.height > 0 else None

    try:
        total_saved = extract_frames_from_video(
            video_path=v_path,
            output_dir=o_dir,
            target_fps=args.fps,
            target_size=target_dim,
        )
        print(f"\n[SUCCESS] Saved {total_saved} frames ready for annotation in: {o_dir}")
        sys.exit(0)
    except Exception as exc:
        print(f"\n[ERROR] Frame extraction failed: {exc}", file=sys.stderr)
        sys.exit(1)
