# Tools of the art pipeline: Blender without a window, as a Python module, and the texture compressor of Khronos.
# See docs/VISUAL_PIPELINE.md.
FROM python:3.13-slim
RUN apt-get update && apt-get install -y --no-install-recommends bzip2 \
    libx11-6 libxrender1 libxxf86vm1 libxfixes3 libxi6 libxkbcommon0 libsm6 libice6 libgl1 libegl1 libgomp1 \
  && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir bpy==5.3.1 pillow==13.0.0
ADD --checksum=sha256:a8781bad05f9624edbf910b7f258cd0a4ba7d3e63b49ecc0a0ab440bf6a0a245 \
  https://github.com/KhronosGroup/KTX-Software/releases/download/v4.4.2/KTX-Software-4.4.2-Linux-x86_64.tar.bz2 /tmp/ktx.tar.bz2
RUN tar xjf /tmp/ktx.tar.bz2 -C /usr/local --strip-components=1 && rm /tmp/ktx.tar.bz2 && ldconfig && ktx --version
