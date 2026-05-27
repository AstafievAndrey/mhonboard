<?php
session_start();

header("Content-Type: application/json");
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit(0);

$host = getenv('MYSQL_HOST');
$db   = getenv('MYSQL_DB');
$user = getenv('MYSQL_USER');
$pass = getenv('MYSQL_PASSWORD');

try {
    $pdo = new PDO("mysql:host=$host;dbname=$db;charset=utf8", $user, $pass);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    // быстрые "миграции" - дя облегченного запуска
    $pdo->exec("CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(100) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )");

    $seedUsers = [
        ['username' => 'simpleuser', 'role' => 'user'],
        ['username' => 'adminuser', 'role' => 'admin'],
    ];

    $seedStmt = $pdo->prepare("INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE role = VALUES(role)");
    foreach ($seedUsers as $seedUser) {
        $seedStmt->execute([
            $seedUser['username'],
            password_hash('changeme', PASSWORD_DEFAULT),
            $seedUser['role']
        ]);
    }

    $pdo->exec("CREATE TABLE IF NOT EXISTS messages (
        id INT AUTO_INCREMENT PRIMARY KEY,
        text VARCHAR(255) NOT NULL,
        status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
        created_by INT NULL,
        CONSTRAINT fk_messages_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )");

    $method = $_SERVER['REQUEST_METHOD'];
    $action = $_GET['action'] ?? '';

    if ($method === 'GET' && $action === 'list') {
        $isAdmin = isset($_SESSION['user']) && ($_SESSION['user']['role'] ?? '') === 'admin';

        if ($isAdmin) {
            $stmt = $pdo->query("SELECT m.*, u.username AS created_by_username FROM messages m LEFT JOIN users u ON u.id = m.created_by ORDER BY m.created_at DESC");
        } else {
            $stmt = $pdo->prepare("SELECT m.*, u.username AS created_by_username FROM messages m LEFT JOIN users u ON u.id = m.created_by WHERE m.status = ? ORDER BY m.created_at DESC");
            $stmt->execute(['approved']);
        }

        echo json_encode($stmt->fetchAll(PDO::FETCH_ASSOC));
    } else if ($method === 'POST' && $action === 'login') {
        $input = json_decode(file_get_contents('php://input'), true);
        $username = trim($input['username'] ?? '');
        $password = $input['password'] ?? '';

        if ($username === '' || $password === '') {
            http_response_code(400);
            echo json_encode(['error' => 'Username и password обязательны']);
        } else {
            $stmt = $pdo->prepare("SELECT id, username, password_hash, role FROM users WHERE username = ? LIMIT 1");
            $stmt->execute([$username]);
            $userRow = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$userRow || !password_verify($password, $userRow['password_hash'])) {
                http_response_code(401);
                echo json_encode(['error' => 'Неверные данные']);
            } else {
                $_SESSION['user'] = [
                    'id' => (int)$userRow['id'],
                    'username' => $userRow['username'],
                    'role' => $userRow['role']
                ];

                echo json_encode([
                    'status' => 'ok',
                    'user' => $_SESSION['user']
                ]);
            }
        }
    } else if ($method === 'GET' && $action === 'me') {
        if (!isset($_SESSION['user'])) {
            http_response_code(401);
            echo json_encode(['error' => 'Не авторизован']);
        } else {
            echo json_encode(['status' => 'ok', 'user' => $_SESSION['user']]);
        }
    } else if ($method === 'POST' && $action === 'logout') {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], $params['secure'], $params['httponly']);
        }
        session_destroy();
        echo json_encode(['status' => 'ok']);
    } else if ($method === 'POST' && $action === 'add') {
        $input = json_decode(file_get_contents('php://input'), true);
        if (!isset($_SESSION['user'])) {
            http_response_code(401);
            echo json_encode(['error' => 'Не авторизован']);
        } else if (!empty($input['text'])) {
            $createdBy = (int)$_SESSION['user']['id'];
            $stmt = $pdo->prepare("INSERT INTO messages (text, created_by) VALUES (?, ?)");
            $stmt->execute([$input['text'], $createdBy]);
            echo json_encode(['status' => 'ok', 'id' => $pdo->lastInsertId()]);
        } else {
            http_response_code(400);
            echo json_encode(['error' => 'Текст обязателен']);
        }
    } else if ($method === 'POST' && $action === 'set_status') {
        $input = json_decode(file_get_contents('php://input'), true);
        $isAdmin = isset($_SESSION['user']) && ($_SESSION['user']['role'] ?? '') === 'admin';
        $messageId = isset($input['id']) ? (int)$input['id'] : 0;
        $status = trim($input['status'] ?? '');
        $allowedStatuses = ['pending', 'approved', 'rejected'];

        if (!$isAdmin) {
            http_response_code(403);
            echo json_encode(['error' => 'Нет доступа']);
        } else if ($messageId <= 0 || !in_array($status, $allowedStatuses, true)) {
            http_response_code(400);
            echo json_encode(['error' => 'Неверный ресурс']);
        } else {
            $stmt = $pdo->prepare("UPDATE messages SET status = ? WHERE id = ?");
            $stmt->execute([$status, $messageId]);
            $existsStmt = $pdo->prepare("SELECT id FROM messages WHERE id = ? LIMIT 1");
            $existsStmt->execute([$messageId]);

            if (!$existsStmt->fetch(PDO::FETCH_ASSOC)) {
                http_response_code(404);
                echo json_encode(['error' => 'Такого сообщения нет']);
            } else {
                echo json_encode(['status' => 'ok']);
            }
        }
    } else {
        http_response_code(404);
        echo json_encode(['error' => 'Неверный action']);
    }
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['error' => $e->getMessage()]);
}
