/**
 * Add the `settings.manage` permission to an existing database and grant it to
 * SUPER_ADMIN and ADMIN. Safe to re-run. Unlike `seed.ts`, which resets every
 * system role's permissions, this leaves customized roles alone.
 *
 *   ./node_modules/.bin/tsx prisma/grant-settings-permission.ts
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const permission = await prisma.permission.upsert({
    where: { key: "settings.manage" },
    update: {},
    create: {
      key: "settings.manage",
      name: "Manage Site Settings",
      resource: "settings",
      action: "manage",
    },
  });
  const roles = await prisma.role.findMany({
    where: { name: { in: ["SUPER_ADMIN", "ADMIN"] } },
    select: { id: true, name: true },
  });
  const { count } = await prisma.rolePermission.createMany({
    data: roles.map((r) => ({ roleId: r.id, permissionId: permission.id })),
    skipDuplicates: true,
  });
  console.log(`settings.manage: granted to ${count} of ${roles.length} roles (the rest already had it)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
