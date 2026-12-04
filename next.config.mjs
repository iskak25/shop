import path from "node:path";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  compress: true,
  // подтягиваем только используемые иконки и анимации вместо целых пакетов
  experimental: { optimizePackageImports: ["lucide-react", "framer-motion"] },
  // отдельная папка сборки, чтобы production-сервер не конфликтовал с `next dev`
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // явный алиас: tsconfig-paths не срабатывает на путях с кириллицей в Windows
  webpack: (config) => {
    config.resolve.alias["@"] = path.join(process.cwd(), "src");
    return config;
  },
};
export default nextConfig;
