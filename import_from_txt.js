const { MongoClient } = require('mongodb');
const fs = require('fs');
const readline = require('readline');
require('dotenv').config(); // 加载 .env 文件中的环境变量

// --- 配置区 ---
// 请将 'codes.txt' 替换为您的实际文件名
const inputFile = 'output.txt';
const mongoURI = process.env.MONGODB_URI;
const dbName = 'verification_db';
const collectionName = 'products';
// --- 配置区结束 ---

/**
 * 主函数，用于连接数据库、读取文件、生成并插入数据
 */
async function importCodesFromFile() {
    // 检查数据库连接字符串是否存在
    if (!mongoURI) {
        console.error('❌ 错误：未在 .env 文件中找到 MONGODB_URI 环境变量。');
        return;
    }

    // 检查输入文件是否存在
    if (!fs.existsSync(inputFile)) {
        console.error(`❌ 错误：找不到输入文件 '${inputFile}'。请确保文件存在于项目根目录。`);
        return;
    }

    const client = new MongoClient(mongoURI);

    try {
        // 1. 连接数据库
        await client.connect();
        console.log('✅ 成功连接到 MongoDB Atlas。');
        const db = client.db(dbName);
        const collection = db.collection(collectionName);

        // 2. 逐行读取文件并处理数据
        console.log(`准备从 '${inputFile}' 文件中读取数据...`);
        const documentsToInsert = [];
        const fileStream = fs.createReadStream(inputFile);
        const rl = readline.createInterface({
            input: fileStream,
            crlfDelay: Infinity // 确保能正确处理 Windows 和 Unix 的换行符
        });

        let lineNumber = 0;
        for await (const line of rl) {
            lineNumber++;
            const trimmedLine = line.trim(); // 去除行首尾的空格

            // 如果行内容不足16位，则跳过
            if (trimmedLine.length < 16) {
                console.warn(`[警告] 第 ${lineNumber} 行内容太短，已跳过。`);
                continue;
            }

            // 提取最后16个字符
            const code = trimmedLine.slice(-16);

            // 验证提取的是否为16位纯数字
            if (!/^\d{16}$/.test(code)) {
                console.warn(`[警告] 第 ${lineNumber} 行: 提取的 "${code}" 不是16位纯数字，已跳过。`);
                continue;
            }

            // 按照指定的结构创建文档对象
            const productDocument = {
                code: code,
                productName: "MESOESTETIC Product (Imported from TXT)", // 可以自定义产品名以作区分
                firstVerified: null,
                verificationCount: 0
            };
            documentsToInsert.push(productDocument);
        }

        // 3. 批量插入数据
        if (documentsToInsert.length > 0) {
            console.log(`数据读取完毕，准备将 ${documentsToInsert.length} 条有效数据批量导入...`);
            const result = await collection.insertMany(documentsToInsert, { ordered: false }); // ordered: false 可以在有重复code时继续插入其他不重复的
            console.log(`✅ 操作成功！${result.insertedCount} 条新文档已成功导入到 '${collectionName}' 集合中。`);
        } else {
            console.log('文件中没有找到任何有效的数据可供导入。');
        }

    } catch (err) {
        // 处理批量插入时可能出现的唯一键冲突错误
        if (err.code === 11000) {
            console.warn(`[部分成功] 导入完成，但有 ${err.result.nInserted} 条数据成功插入，其余数据因 code 重复而被跳过。`);
        } else {
            console.error('❌ 操作失败:', err);
        }
    } finally {
        // 4. 确保关闭数据库连接
        await client.close();
        console.log('数据库连接已关闭。');
    }
}

// 执行主函数
importCodesFromFile();