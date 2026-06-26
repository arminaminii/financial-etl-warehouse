#!/bin/bash
while true; do
  cd /home/z/django-website
  python3 manage.py runserver 0.0.0.0:8001 2>&1
  echo "Django stopped, restarting in 2s..."
  sleep 2
done