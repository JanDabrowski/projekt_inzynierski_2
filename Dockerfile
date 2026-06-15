FROM node:20-alpine

# Utworzenie katalogu aplikacji wewnątrz kontenera
WORKDIR /usr/src/app

# Skopiowanie plików z zależnościami
COPY package*.json ./

# Instalacja zależności
RUN npm install

# Skopiowanie reszty kodu aplikacji
COPY . .

# Wystawienie portu
EXPOSE 3000

# Komenda uruchamiająca serwer
CMD [ "npm", "start" ]
