#!/bin/bash
# 학교 전시를 Claude 문장 모델로 연다. 단어 교정과 인터넷 단절 시 문장은 로컬 Ollama가 맡는다.
# 키는 jeju-exhibition/.env의 ANTHROPIC_API_KEY. 모델은 SENTENCE_MODEL로 바꾼다(기본 claude-haiku-5-5).
export SENTENCE_PROVIDER=claude
export SENTENCE_DEADLINE_MS="${SENTENCE_DEADLINE_MS:-30000}"
exec "$(dirname -- "$0")/학교 전시 시작.command"
