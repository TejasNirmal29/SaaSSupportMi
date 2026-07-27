import Appconfig from "@/configs/main.mts";
import bcrypt from "bcrypt";

class BcryptService {
  public static async hashPassword(password: string): Promise<string> {
    return await bcrypt.hash(password, Appconfig.SALT);
  }

  public static async comparePassword(
    password: string,
    hashedPassword: string,
  ): Promise<boolean> {
    return await bcrypt.compare(password, hashedPassword);
  }
}

export default BcryptService;
