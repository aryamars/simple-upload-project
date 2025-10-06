# Base image untuk aplikasi Node.js
FROM node:20-alpine

# Set working directory di dalam container
WORKDIR /usr/src/app

# Copy package.json dan install dependensi
COPY package*.json ./
RUN npm install

# Copy kode aplikasi
COPY . .

# Expose port yang digunakan aplikasi
EXPOSE 3000

# Command untuk menjalankan aplikasi
CMD [ "npm", "start" ]